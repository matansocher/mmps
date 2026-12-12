import { env } from 'node:process';
import { fetchText } from '@services/http-retry';
import { BOOKING_API_BASE_URL, BOOKING_API_HOST } from '../constants';

// Per attempt: adding a hotel watch makes two retried requests in a row, which must fit a chatbot turn (180s).
const REQUEST_TIMEOUT_MS = 20_000;

export function validateRapidApiKey(): string {
  if (!env.RAPIDAPI_BOOKING_KEY) {
    throw new Error('RAPIDAPI_BOOKING_KEY is not configured. Subscribe to booking-com15 at https://rapidapi.com/DataCrawler/api/booking-com15');
  }
  return env.RAPIDAPI_BOOKING_KEY;
}

function getRapidApiHeaders(): Record<string, string> {
  return {
    'x-rapidapi-key': validateRapidApiKey(),
    'x-rapidapi-host': BOOKING_API_HOST,
  };
}

export async function rapidApiGet<T>(path: string, params: Record<string, string | number>): Promise<T> {
  validateRapidApiKey();

  const url = new URL(`${BOOKING_API_BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }

  const { body } = await fetchText(url.toString(), { label: path, timeoutMs: REQUEST_TIMEOUT_MS, headers: getRapidApiHeaders(), retryEmptyBody: true });
  return JSON.parse(body) as T;
}
