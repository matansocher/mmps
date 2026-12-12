import axios from 'axios';
import { getErrorMessage, Logger } from '@core/utils';
import { retryTransient } from '@services/http-retry';
import type { Earthquake, USGSResponse } from './types';

const USGS_BASE_URL = 'https://earthquake.usgs.gov/fdsnws/event/1/query';
const USGS_DAY_FEED_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson';
const MIN_MAGNITUDE = 4.0;
const DAY_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const BASE_DELAY_MS = 500;
const logger = new Logger('USGS');

type GetEarthquakesOptions = {
  readonly minMagnitude?: number;
  readonly startTime?: Date;
  readonly endTime?: Date;
  readonly limit?: number;
  readonly orderBy?: 'time' | 'time-asc' | 'magnitude' | 'magnitude-asc';
};

export async function getRecentEarthquakes(options: GetEarthquakesOptions = {}): Promise<Earthquake[]> {
  const now = Date.now();
  const { minMagnitude = MIN_MAGNITUDE, startTime = new Date(now - 15 * 60 * 1000), endTime, limit = 100, orderBy = 'time' } = options;

  // USGS recommends summary feeds over custom queries for automated real-time polling.
  if (
    startTime.getTime() >= now - DAY_MS &&
    startTime.getTime() <= now &&
    (!endTime || (endTime.getTime() >= startTime.getTime() && endTime.getTime() <= now)) &&
    Number.isFinite(minMagnitude) &&
    minMagnitude >= -10 &&
    minMagnitude <= 10 &&
    Number.isInteger(limit) &&
    limit > 0 &&
    limit <= 20_000
  ) {
    const data = await getUSGSResponse(USGS_DAY_FEED_URL);
    const end = endTime?.getTime() ?? now;
    const earthquakes = data.features.filter((quake) => {
      const { mag, time } = quake.properties;
      return typeof mag === 'number' && mag >= minMagnitude && time >= startTime.getTime() && time <= end;
    });
    const ascending = orderBy.endsWith('-asc');
    const byMagnitude = orderBy.startsWith('magnitude');
    earthquakes.sort((a, b) => {
      const difference = byMagnitude ? a.properties.mag - b.properties.mag : a.properties.time - b.properties.time;
      return ascending ? difference : -difference;
    });
    return earthquakes.slice(0, limit);
  }

  const params: Record<string, string> = {
    format: 'geojson',
    starttime: startTime.toISOString(),
    minmagnitude: String(minMagnitude),
    orderby: orderBy,
    limit: String(limit),
  };

  if (endTime) {
    params.endtime = endTime.toISOString();
  }

  return (await getUSGSResponse(USGS_BASE_URL, params)).features;
}

async function getUSGSResponse(url: string, params?: Record<string, string>): Promise<USGSResponse> {
  let attempt = 0;
  let startedAt = 0;

  const describeFailure = (error: unknown): string => {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    const code = axios.isAxiosError(error) ? error.code : undefined;
    return `USGS request failed in ${Date.now() - startedAt}ms (attempt ${attempt}, code ${code ?? 'none'}, status ${status ?? 'none'}): ${url}: ${getErrorMessage(error)}`;
  };

  try {
    return await retryTransient(
      async () => {
        attempt++;
        startedAt = Date.now();
        const response = await axios.get<USGSResponse>(url, { params, timeout: REQUEST_TIMEOUT_MS });
        if (response.status !== 200 || !Array.isArray(response.data?.features)) {
          throw new Error(`Invalid USGS response (status ${response.status}): expected an earthquake feature collection`);
        }
        logger.debug(`Request succeeded in ${Date.now() - startedAt}ms (attempt ${attempt}): ${url}`);
        return response.data;
      },
      { baseDelayMs: BASE_DELAY_MS, onRetry: (error, _retry, delayMs) => logger.warn(`${describeFailure(error)}; retrying in ${delayMs}ms`) },
    );
  } catch (error) {
    // Callers report the failure. Logging it as an error here too would alert twice.
    logger.warn(describeFailure(error));
    throw error;
  }
}

export async function getEarthquakesAboveMagnitude(minMagnitude: number, hoursBack: number = 24): Promise<Earthquake[]> {
  const startTime = new Date(Date.now() - hoursBack * 60 * 60 * 1000);
  return getRecentEarthquakes({ minMagnitude, startTime, orderBy: 'magnitude', limit: 50 });
}
