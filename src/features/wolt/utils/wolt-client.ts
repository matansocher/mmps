import axios from 'axios';
import { env } from 'node:process';
import { sleep } from '@core/utils';
import { DELAY_BETWEEN_RESTAURANTS_BATCHES_MS, LIVE_LOOKUP_TIMEOUT_MS, RELAY_REQUEST_TIMEOUT_MS, RESTAURANTS_BASE_URL, SEARCH_BASE_URL, VENUE_BASE_URL } from '../wolt.config';

export type WoltPoint = {
  readonly lat: number;
  readonly lon: number;
};

export type WoltApiItem = {
  readonly title?: string;
  readonly image?: { readonly url?: string };
  readonly venue?: {
    readonly id?: string;
    readonly online: boolean;
    readonly slug: string;
    readonly tags?: unknown;
    readonly price_range?: unknown;
    readonly rating?: { readonly score?: unknown };
    readonly estimate?: unknown;
    readonly estimate_range?: unknown;
    readonly short_description?: unknown;
  };
};

type WoltApiPage = {
  readonly sections?: readonly ({ readonly items?: readonly (WoltApiItem | null)[] } | null)[];
};

export type WoltVenueStatus = {
  readonly id: string;
  readonly name: string;
  readonly online: boolean;
};

type RelayResponse<T> = {
  readonly results?: readonly T[];
};

type RelayItemsResult = {
  readonly status: number;
  readonly items?: readonly WoltApiItem[];
};

type RelayVenueResult = {
  readonly status: number;
  readonly venue?: WoltVenueStatus | null;
};

const LANGUAGE_HEADERS = { 'app-language': 'en' };

// Heroku dyno IPs are shared and rate-limited by Wolt's edge, causing immediate 429s. When WOLT_RELAY_URL is set,
// requests go through scripts/wolt-relay.gs, running on a cleaner egress IP. Unset, Wolt is called directly.
function buildRelayUrl(relayUrl: string, params: Record<string, string>): string {
  const url = new URL(relayUrl);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

function formatPoints(points: readonly WoltPoint[]): string {
  return points.map(({ lat, lon }) => `${lat},${lon}`).join(';');
}

function getPageItems(page: WoltApiPage | null): WoltApiItem[] {
  const sections = Array.isArray(page?.sections) ? page.sections : [];
  return sections.flatMap((section) => (Array.isArray(section?.items) ? section.items : [])).filter((item) => !!item);
}

// the restaurants that deliver to each point, in the order of the points. A point that failed is null, except the first one, which throws
export async function fetchRestaurantItems(points: readonly WoltPoint[]): Promise<(readonly WoltApiItem[] | null)[]> {
  const relayUrl = env.WOLT_RELAY_URL;
  if (!relayUrl) return fetchRestaurantItemsDirectly(points);

  const [{ lat, lon }] = points;
  // Apps Script follows a 302 to a googleusercontent download URL, so the relay needs more than the global 30s axios default
  const url = buildRelayUrl(relayUrl, { points: formatPoints(points), lat: `${lat}`, lon: `${lon}` });
  const { data } = await axios.get<(RelayResponse<RelayItemsResult> & WoltApiPage) | null>(url, { timeout: RELAY_REQUEST_TIMEOUT_MS });
  // a relay from before ?points= was supported answers with Wolt's response for lat and lon, which is the first point
  if (!data?.results) return [getPageItems(data), ...points.slice(1).map(() => null)];

  const [first] = data.results;
  if (first?.status !== 200) throw new Error(`Wolt answered with status ${first?.status}`);
  return points.map((_, index) => (data.results?.[index]?.status === 200 ? (data.results[index].items ?? []) : null));
}

async function fetchRestaurantItemsDirectly(points: readonly WoltPoint[]): Promise<(readonly WoltApiItem[] | null)[]> {
  const results: (readonly WoltApiItem[] | null)[] = [];
  for (const [index, { lat, lon }] of points.entries()) {
    if (index > 0) await sleep(DELAY_BETWEEN_RESTAURANTS_BATCHES_MS);
    try {
      const { data } = await axios.get<WoltApiPage | null>(`${RESTAURANTS_BASE_URL}?lat=${lat}&lon=${lon}`);
      results.push(getPageItems(data));
    } catch (err) {
      if (index === 0) throw err;
      results.push(null);
    }
  }
  return results;
}

// Wolt's own search around each point, in the order of the points. A point that failed is null
export async function searchItems(query: string, points: readonly WoltPoint[]): Promise<(readonly WoltApiItem[] | null)[]> {
  const relayUrl = env.WOLT_RELAY_URL;
  if (relayUrl) {
    const results = await getRelayResults<RelayItemsResult>(relayUrl, { q: query, points: formatPoints(points) });
    return points.map((_, index) => (results[index]?.status === 200 ? (results[index].items ?? []) : null));
  }
  const responses = await Promise.allSettled(
    points.map(({ lat, lon }) => axios.post<WoltApiPage | null>(SEARCH_BASE_URL, { q: query, target: 'venues', lat, lon }, { headers: LANGUAGE_HEADERS, timeout: LIVE_LOOKUP_TIMEOUT_MS })),
  );
  return responses.map((response) => (response.status === 'fulfilled' ? getPageItems(response.value.data) : null));
}

// the current status of each restaurant, in the order of the slugs. One that failed or doesn't exist is null
export async function fetchVenueStatuses(slugs: readonly string[], timeout = LIVE_LOOKUP_TIMEOUT_MS): Promise<(WoltVenueStatus | null)[]> {
  const relayUrl = env.WOLT_RELAY_URL;
  if (relayUrl) {
    const results = await getRelayResults<RelayVenueResult>(relayUrl, { venues: slugs.join(',') }, timeout);
    return slugs.map((_, index) => toVenueStatus(results[index]?.venue));
  }
  const responses = await Promise.allSettled(
    slugs.map((slug) => axios.get<{ readonly venue?: WoltVenueStatus } | null>(`${VENUE_BASE_URL}/${encodeURIComponent(slug)}/dynamic/`, { headers: LANGUAGE_HEADERS, timeout })),
  );
  return responses.map((response) => (response.status === 'fulfilled' ? toVenueStatus(response.value.data?.venue) : null));
}

async function getRelayResults<T>(relayUrl: string, params: Record<string, string>, timeout = LIVE_LOOKUP_TIMEOUT_MS): Promise<readonly T[]> {
  const { data } = await axios.get<RelayResponse<T> | null>(buildRelayUrl(relayUrl, params), { timeout });
  if (!Array.isArray(data?.results)) throw new Error('The relay does not support this request, it needs the latest scripts/wolt-relay.gs');
  return data.results;
}

function toVenueStatus(venue: WoltVenueStatus | null | undefined): WoltVenueStatus | null {
  return venue?.id && venue.name && typeof venue.online === 'boolean' ? { id: venue.id, name: venue.name, online: venue.online } : null;
}
