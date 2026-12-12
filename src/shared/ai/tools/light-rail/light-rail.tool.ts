import { tool } from '@langchain/core/tools';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { env } from 'node:process';
import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getServiceDate } from '@services/israel-rail';
import {
  buildLightRailNetwork,
  findLastLightRailDepartures,
  findLightRailDepartures,
  findLightRailDeparturesByDirection,
  findLightRailInterchange,
  findLightRailStations,
  findLightRailStationsNearPlace,
  findLightRailStationsNearPoint,
  getLightRailTimetable,
  hasDirectLightRailTrip,
} from '@services/light-rail';
import type { GeoPoint, LightRailDeparture, LightRailStation, LightRailTimetable } from '@services/light-rail';

// Beyond this walking time the place is not really "near" the Red Line.
const FAR_WALKING_MINUTES = 25;

const schema = z.object({
  action: z
    .enum(['departures', 'last_train', 'nearest_station', 'station_map'])
    .optional()
    .describe(
      '"departures" (default): upcoming trips from a station, to a destination station or (without "to") in every direction. "last_train": the final scheduled trips of the night between two stations. "nearest_station": the closest Red Line stations to a place or coordinates. "station_map": a map image of the whole line with all its stations',
    ),
  from: z.string().optional().describe('departures / last_train: origin Red Line station name as the user said it, in Hebrew or English (e.g. "ארלוזורוב", "Allenby", "קריית אריה")'),
  to: z
    .string()
    .optional()
    .describe(
      'departures (optional, omit when the user did not name a destination) / last_train: destination Red Line station name as the user said it, in Hebrew or English (e.g. "אלנבי", "Petah Tikva Central Station", "הקוממיות")',
    ),
  place: z.string().optional().describe('nearest_station: a place, address or landmark as the user said it, with the city if known (e.g. "דיזנגוף סנטר", "Rothschild 22 Tel Aviv", "קניון עזריאלי")'),
  lat: z.number().optional().describe('nearest_station: latitude of a location the user shared (use instead of place)'),
  lon: z.number().optional().describe('nearest_station: longitude of a location the user shared (use instead of place)'),
  date: z.string().optional().describe('Travel date in YYYY-MM-DD format, Israel time. Omit for today'),
  time: z.string().optional().describe('Earliest departure time in HH:mm (24h) format, Israel time. Omit for now'),
  limit: z.number().int().min(1).max(10).optional().describe('How many upcoming departures to return (default 5)'),
});

type ResolutionError = { readonly error: Record<string, unknown> };
type StationResolution = { readonly station: LightRailStation; readonly error?: undefined } | ResolutionError;

function resolveStation(stations: readonly LightRailStation[], query: string, role: 'from' | 'to'): StationResolution {
  const matches = findLightRailStations(stations, query);
  if (matches.length === 1) {
    return { station: matches[0] };
  }
  if (matches.length > 1) {
    return { error: { error: `Ambiguous ${role} station "${query}"`, candidates: matches.map(({ nameEn, nameHe }) => ({ nameEn, nameHe })) } };
  }
  return { error: { error: `Unknown ${role} station "${query}"`, allStations: stations.map(({ nameEn, nameHe }) => `${nameEn} / ${nameHe}`) } };
}

function buildGoogleMapsTransitUrl(origin: LightRailStation, destination: LightRailStation): string {
  const params = new URLSearchParams({ api: '1', origin: `${origin.lat},${origin.lon}`, destination: `${destination.lat},${destination.lon}`, travelmode: 'transit' });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function buildGoogleMapsWalkingUrl(origin: GeoPoint, station: LightRailStation): string {
  const params = new URLSearchParams({ api: '1', origin: `${origin.lat},${origin.lon}`, destination: `${station.lat},${station.lon}`, travelmode: 'walking' });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

async function nearestStation(timetable: LightRailTimetable, { place, lat, lon }: z.infer<typeof schema>) {
  const point = typeof lat === 'number' && typeof lon === 'number' ? { lat, lon } : undefined;
  if (!point && !place?.trim()) {
    return { error: 'Provide a place or lat/lon for nearest_station' };
  }
  const result = point ? await findLightRailStationsNearPoint(timetable.stations, point) : place && (await findLightRailStationsNearPlace(timetable.stations, place));
  if (!result) {
    return { error: `Could not find the place "${place}"` };
  }

  const stations = result.stations.map(({ station, walkingMeters, walkingMinutes, walkingIsEstimate }) => ({
    nameHe: station.nameHe,
    nameEn: station.nameEn,
    walkingMinutes,
    walkingMeters,
    walkingIsEstimate,
    walkingDirectionsUrl: buildGoogleMapsWalkingUrl(result.origin, station),
  }));
  return {
    line: 'Red Line (הקו האדום)',
    origin: result.origin.label ?? `${result.origin.lat},${result.origin.lon}`,
    farFromLine: !stations.length || stations[0].walkingMinutes > FAR_WALKING_MINUTES,
    stations,
  };
}

function stationMap(timetable: LightRailTimetable) {
  const { stations, edges } = buildLightRailNetwork(timetable);
  const onLine = [...new Set(edges.flat())].sort((a, b) => a - b).map((index) => stations[index]);
  return {
    line: 'Red Line (הקו האדום)',
    stationMap: true,
    mapImageAttached: Boolean(env.GOOGLE_MAPS_API_KEY),
    stationCount: onLine.length,
    stations: onLine.map(({ nameHe, nameEn }) => ({ nameHe, nameEn })),
  };
}

type ResolvedTrip = { readonly origin: LightRailStation; readonly destination?: LightRailStation; readonly error?: undefined };

function resolveTrip(timetable: LightRailTimetable, { action, from, to }: z.infer<typeof schema>): ResolvedTrip | ResolutionError {
  if (!from || (!to && action === 'last_train')) {
    return { error: { error: `${action === 'last_train' ? 'Both from and to are' : 'from is'} required for ${action ?? 'departures'}` } };
  }
  const origin = resolveStation(timetable.stations, from, 'from');
  if (origin.error) {
    return { error: origin.error };
  }
  if (!to) {
    return { origin: origin.station };
  }
  const destination = resolveStation(timetable.stations, to, 'to');
  if (destination.error) {
    return { error: destination.error };
  }
  if (origin.station.id === destination.station.id) {
    return { error: { error: 'Origin and destination are the same station' } };
  }
  return { origin: origin.station, destination: destination.station };
}

function mapDepartures(departures: ReturnType<typeof findLightRailDepartures>) {
  return departures.map(({ terminus, ...departure }) => ({ ...departure, towards: { nameHe: terminus.nameHe, nameEn: terminus.nameEn } }));
}

function arrivalDate({ date, departureTime, arrivalTime }: LightRailDeparture): string {
  if (arrivalTime >= departureTime) {
    return date;
  }
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function stationNames({ nameHe, nameEn }: LightRailStation) {
  return { nameHe, nameEn };
}

async function departures(timetable: LightRailTimetable, input: z.infer<typeof schema>) {
  const { date, time, limit } = input;
  const trip = resolveTrip(timetable, input);
  if (trip.error) {
    return trip.error;
  }
  const { origin, destination } = trip;

  const nowLocal = toZonedTime(new Date(), DEFAULT_TIMEZONE);
  const searchDate = date ?? format(nowLocal, 'yyyy-MM-dd');
  const searchTime = time ?? format(nowLocal, 'HH:mm');

  const base = { line: 'Red Line (הקו האדום)', dataSource: 'scheduled timetable (not live)', from: stationNames(origin), searchedFrom: `${searchDate} ${searchTime}` };

  if (!destination) {
    const directions = findLightRailDeparturesByDirection(timetable, { fromStationId: origin.id, date: searchDate, time: searchTime, limit });
    return {
      ...base,
      directions: directions.map(({ towards, departures }) => ({
        towards: stationNames(towards),
        departures: departures.map(({ terminus, ...departure }) => ({ ...departure, terminus: stationNames(terminus) })),
      })),
    };
  }

  const verifyUrl = buildGoogleMapsTransitUrl(origin, destination);
  if (!hasDirectLightRailTrip(timetable, origin.id, destination.id)) {
    const changeAt = findLightRailInterchange(timetable, origin.id, destination.id);
    if (!changeAt) {
      return { ...base, to: stationNames(destination), noDirectTrip: true, departures: [], verifyUrl };
    }
    const firstLeg = findLightRailDepartures(timetable, { fromStationId: origin.id, toStationId: changeAt.id, date: searchDate, time: searchTime, limit });
    const firstArrival = firstLeg[0];
    const secondLeg = firstArrival
      ? findLightRailDepartures(timetable, { fromStationId: changeAt.id, toStationId: destination.id, date: arrivalDate(firstArrival), time: firstArrival.arrivalTime, limit })
      : [];
    return { ...base, to: stationNames(destination), noDirectTrip: true, changeAt: stationNames(changeAt), firstLeg: mapDepartures(firstLeg), secondLeg: mapDepartures(secondLeg), verifyUrl };
  }

  const departures = findLightRailDepartures(timetable, { fromStationId: origin.id, toStationId: destination.id, date: searchDate, time: searchTime, limit });
  return { ...base, to: stationNames(destination), departures: mapDepartures(departures), verifyUrl };
}

async function lastTrain(timetable: LightRailTimetable, input: z.infer<typeof schema>) {
  const trip = resolveTrip(timetable, input);
  if (trip.error) {
    return trip.error;
  }
  const { origin, destination } = trip;
  if (!destination) {
    return { error: 'Both from and to are required for last_train' };
  }

  const nowLocal = toZonedTime(new Date(), DEFAULT_TIMEZONE);
  const serviceDate = input.date ?? getServiceDate(nowLocal);
  if (!hasDirectLightRailTrip(timetable, origin.id, destination.id)) {
    const changeAt = findLightRailInterchange(timetable, origin.id, destination.id);
    return {
      line: 'Red Line (הקו האדום)',
      dataSource: 'scheduled timetable (not live)',
      from: stationNames(origin),
      to: stationNames(destination),
      serviceDate,
      noDirectTrip: true,
      changeAt: changeAt ? stationNames(changeAt) : null,
      firstLeg: changeAt ? mapDepartures(findLastLightRailDepartures(timetable, { fromStationId: origin.id, toStationId: changeAt.id, date: serviceDate, limit: input.limit })) : [],
      secondLeg: changeAt ? mapDepartures(findLastLightRailDepartures(timetable, { fromStationId: changeAt.id, toStationId: destination.id, date: serviceDate, limit: input.limit })) : [],
      verifyUrl: buildGoogleMapsTransitUrl(origin, destination),
    };
  }
  const departures = findLastLightRailDepartures(timetable, { fromStationId: origin.id, toStationId: destination.id, date: serviceDate, limit: input.limit });
  const nowKey = format(nowLocal, 'yyyy-MM-dd HH:mm');
  const last = departures[departures.length - 1];

  return {
    line: 'Red Line (הקו האדום)',
    dataSource: 'scheduled timetable (not live)',
    from: { nameHe: origin.nameHe, nameEn: origin.nameEn },
    to: { nameHe: destination.nameHe, nameEn: destination.nameEn },
    serviceDate,
    departures: mapDepartures(departures),
    lastTrainAlreadyLeft: !!last && `${last.date} ${last.departureTime}` < nowKey,
    verifyUrl: buildGoogleMapsTransitUrl(origin, destination),
  };
}

async function runner(input: z.infer<typeof schema>) {
  const timetable = await getLightRailTimetable();
  if (input.action === 'nearest_station') {
    return nearestStation(timetable, input);
  }
  if (input.action === 'station_map') {
    return stationMap(timetable);
  }
  return input.action === 'last_train' ? lastTrain(timetable, input) : departures(timetable, input);
}

export const lightRailTool = tool(runner, {
  name: 'light_rail',
  description: `Tel Aviv light rail Red Line (הרכבת הקלה / הקו האדום, Petah Tikva ↔ Tel Aviv ↔ Bat Yam, incl. the Kiryat Arye branch): upcoming departures between two of its stations from the official Ministry of Transport timetable (action "departures"), the closest stations to a place (action "nearest_station"), or a map of all its stations (action "station_map").
Rules:
- Use this (not israel_rail) whenever the user mentions the light rail / רכבת קלה / הקו האדום / רק"ל, or both stations are Red Line stops that are not Israel Railways stations (e.g. Allenby, Carlebach, Elifelet, Bialik, HaKomemiyut).
- Pass station names exactly as the user wrote them (Hebrew or English); the tool resolves them. Convert relative times ("tomorrow at 8", "in an hour", "מחר בבוקר") to date + time in Israel time.
- If the result has "candidates", ask which station they meant (or re-call with the obvious one). If it has "allStations", pick the closest real station and re-call, or ask the user.
- The times are the SCHEDULED timetable, not live tracking — say so briefly (e.g. "לפי לוח הזמנים" / "scheduled").
- If the user names only an origin ("when is the next/first light rail from Kiryat Arye?"), omit "to" — never guess a destination. The result then has "directions": one group per direction (towards = the far end), each departure with its own terminus.
- "First train" questions ("מתי הרכבת הקלה הראשונה...", "first light rail tomorrow"): call departures with time "04:00" on that date and lead with the first departure (if its date is later than asked, say service only starts then).
- Reply format: one line per departure: departure → arrival, duration, and the direction (towards). Mention the date only if it is not today.
- If noDirectTrip is true, no single trip connects the two stations (e.g. the Kiryat Arye branch and Petah Tikva Central): say to change at changeAt, list firstLeg (origin → changeAt) and then secondLeg (changeAt → destination). Do not say there is no service.
- If departures (or every directions group) is empty and noDirectTrip is not set, say there are no more scheduled trips for that time and suggest a later time. Do not blame Shabbat unless the asked time is between Friday afternoon and Saturday evening.
- ALWAYS end the reply with verifyUrl as a markdown link (e.g. [Open in Google Maps](url) / [פתיחה בגוגל מפות](url)).
- Use station names in the user's language (nameHe for Hebrew, nameEn for English).
nearest_station rules:
- Use it when the user asks for the closest / nearest light rail station to a place ("מה התחנה הקרובה לדיזנגוף סנטר?", "nearest light rail to Rothschild 22") or shares a location (pass lat/lon).
- Reply with the closest station first: name, walking minutes and distance (meters, or km above 1000), then the other options in one short line each. If walkingIsEstimate is true, say the walking time is approximate ("בערך" / "about").
- Add each station's walkingDirectionsUrl as a markdown link (e.g. [Walking directions](url) / [הוראות הליכה](url)).
- If farFromLine is true, say the place is not really near the Red Line.
- If the user also asked for trains from there (e.g. "and when is the next train to Allenby?"), call action "departures" from the nearest station afterwards.
last_train rules:
- Use it for "last train" questions ("מתי הרכבת הקלה האחרונה מאלנבי לפתח תקווה?", "last light rail to Bat Yam tonight"). The night runs until ~04:00, so trips after midnight count as tonight; pass date only for another evening.
- departures is chronological and its LAST item is the final scheduled trip. Lead with it (departure → arrival, towards), then list the others briefly. Say it is the scheduled timetable.
- If lastTrainAlreadyLeft is true, say tonight's last trip has already left.
- If noDirectTrip is true, the final trip that makes it is the last secondLeg departure from changeAt, and the last firstLeg trip arriving at changeAt before it; explain the change.
- If departures is empty, say there is no service that evening (the line does not run on Friday night) and suggest another evening.
- Same verifyUrl link rule as "departures".
station_map rules:
- Use it when the user asks for a map, route or list of the light rail stations ("יש לך מפת תחנות של הרכבת הקלה?", "show me the Red Line map", "אילו תחנות יש בקו האדום?"). Never use web_search to find a map for this.
- If mapImageAttached is true, a map image of the line is sent with your reply: say so in one short line ("הנה מפת הקו האדום 👇" / "Here's the Red Line map 👇") and add at most one line of context (e.g. the end stations and the Kiryat Arye branch). Do NOT list all the stations unless the user asked for the list.
- If mapImageAttached is false, list the stations in line order instead.`,
  schema,
});
