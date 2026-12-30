import { getDateString } from '@core/utils';
import type { WrappedTripRoute } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const FLIGHT_TITLE = /^Flight [^:]+: (.+) to (.+)$/i; // Format: "Flight AB123: Rome to New York"

export type WrappedEvent = {
  readonly title: string;
  readonly start: Date;
};

type Flight = {
  readonly from: string;
  readonly to: string;
  readonly start: Date;
};

function parseFlight({ title, start }: WrappedEvent): Flight[] {
  const match = FLIGHT_TITLE.exec(title.trim());
  return match ? [{ from: match[1], to: match[2], start }] : [];
}

function toRoute(flights: readonly Flight[]): WrappedTripRoute {
  const stays = flights.slice(0, -1).map((flight, i) => flights[i + 1].start.getTime() - flight.start.getTime());
  const destinationIndex = stays.indexOf(Math.max(...stays));
  const startDate = getDateString(flights[0].start);
  const endDate = getDateString(flights[flights.length - 1].start);
  return {
    stops: [flights[0].from, ...flights.slice(0, destinationIndex + 1).map(({ to }) => to)],
    destination: flights[destinationIndex].to,
    startDate,
    endDate,
    nights: Math.round((Date.parse(endDate) - Date.parse(startDate)) / DAY_MS),
  };
}

// The longest round trip of the year, read from the flights in the calendar. Home is where the first flight leaves from.
export function findLongestTrip(events: readonly WrappedEvent[]): WrappedTripRoute | null {
  const flights = events.flatMap(parseFlight).sort((a, b) => a.start.getTime() - b.start.getTime());
  if (!flights.length) return null;

  const home = flights[0].from;
  const trips: WrappedTripRoute[] = [];
  let current: Flight[] = [];
  for (const flight of flights) {
    if (flight.from === home) current = [];
    current.push(flight);
    if (flight.to === home && current.length > 1) {
      trips.push(toRoute(current));
      current = [];
    }
  }
  return trips.sort((a, b) => b.nights - a.nights)[0] ?? null;
}
