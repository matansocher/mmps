import axios from 'axios';
import { env } from 'node:process';
import { chunk, getErrorMessage, Logger, sleep } from '@core/utils';
import type { WoltRestaurant } from '@shared/wolt';
import {
  CITIES_BASE_URL,
  CITIES_SLUGS_SUPPORTED,
  DELAY_BETWEEN_CITY_RETRIES_MS,
  DELAY_BETWEEN_RESTAURANTS_BATCHES_MS,
  MAX_CITY_FETCH_RETRIES,
  MAX_CONCURRENT_RESTAURANTS_REQUESTS,
  RELAY_REQUEST_TIMEOUT_MS,
  RESTAURANT_LINK_BASE_URL,
  RESTAURANTS_BASE_URL,
} from '../wolt.config';

type WoltCity = {
  readonly lat: number;
  readonly lon: number;
  readonly areaSlug: string;
};

type WoltApiCity = {
  readonly slug: string;
  readonly country_code_alpha2?: string;
  readonly location: { readonly coordinates: readonly [number, number] }; // Format: [lon, lat]
};

type WoltApiItem = {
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

type WoltApiRestaurantsPage = {
  readonly sections?: readonly ({ readonly items?: readonly (WoltApiItem | null)[] } | null)[];
};

type WoltVenueItem = {
  readonly id: string;
  readonly name: string;
  readonly photo?: string;
  readonly venue: NonNullable<WoltApiItem['venue']>;
};

// Heroku dyno IPs are shared and rate-limited by Wolt's edge, causing immediate 429s on the heavy
// restaurants-list endpoint. When WOLT_RELAY_URL is set, route that fetch through a relay (e.g. a free
// Google Apps Script web app) running on a cleaner egress IP. Falls back to a direct request when unset.
function buildRestaurantsUrl(lat: number, lon: number): string {
  const relayUrl = env.WOLT_RELAY_URL;
  if (relayUrl) {
    const separator = relayUrl.includes('?') ? '&' : '?';
    return `${relayUrl}${separator}lat=${lat}&lon=${lon}`;
  }
  return `${RESTAURANTS_BASE_URL}?lat=${lat}&lon=${lon}`;
}

// venues are looked up across all sections rather than at a fixed index, and malformed items are skipped instead of failing the whole city
function getVenueItems(data: WoltApiRestaurantsPage | null): WoltVenueItem[] {
  const sections = Array.isArray(data?.sections) ? data.sections : [];
  // the same venue can appear in more than one section
  const itemsById = new Map<string, WoltVenueItem>();
  for (const section of sections) {
    for (const item of Array.isArray(section?.items) ? section.items : []) {
      const id = item?.venue?.id;
      if (id && item.title && !itemsById.has(id)) {
        itemsById.set(id, { id, name: item.title, photo: item.image?.url, venue: item.venue });
      }
    }
  }
  return [...itemsById.values()];
}

async function fetchCityRestaurants(city: WoltCity): Promise<WoltRestaurant[]> {
  const url = buildRestaurantsUrl(city.lat, city.lon);
  // Apps Script follows a 302 to a googleusercontent download URL, so the relay needs more than the
  // global 30s axios default to finish a multi-megabyte response.
  const timeout = env.WOLT_RELAY_URL ? RELAY_REQUEST_TIMEOUT_MS : undefined;
  const { data } = await axios.get<WoltApiRestaurantsPage | null>(url, { timeout });
  const items = getVenueItems(data);
  // an error page or a changed layout - failing keeps the city's previous restaurants instead of wiping them
  if (!items.length) {
    throw new Error(`No restaurants found in the response for ${city.areaSlug}`);
  }

  return items.map(({ id, name, photo, venue }) => {
    const { online: isOnline, slug, tags, price_range: priceRange, rating, estimate, estimate_range: estimateRange, short_description: shortDescription } = venue;
    const link = RESTAURANT_LINK_BASE_URL.replace('{area}', city.areaSlug).replace('{slug}', slug);
    return {
      id,
      name,
      isOnline,
      slug,
      area: city.areaSlug,
      photo,
      link,
      tags: Array.isArray(tags) ? tags : undefined,
      priceRange: typeof priceRange === 'number' ? priceRange : undefined,
      rating: rating && typeof rating.score === 'number' ? rating.score : undefined,
      estimateMinutes: typeof estimate === 'number' ? estimate : undefined,
      estimateRange: typeof estimateRange === 'string' && estimateRange ? estimateRange : undefined,
      shortDescription: typeof shortDescription === 'string' ? shortDescription : undefined,
    };
  });
}

type CityFetchResult = {
  readonly restaurants: WoltRestaurant[];
  readonly failedCities: WoltCity[];
};

// Both the relay (Apps Script serializes invocations) and Wolt's edge (429s on bursts) choke when all
// cities are requested at once, so walk through them in small batches.
async function fetchCitiesInBatches(cities: WoltCity[]): Promise<CityFetchResult> {
  const restaurants: WoltRestaurant[] = [];
  const failedCities: WoltCity[] = [];

  const batches = chunk(cities, MAX_CONCURRENT_RESTAURANTS_REQUESTS);
  for (const [batchIndex, batch] of batches.entries()) {
    const results = await Promise.allSettled(batch.map((city) => fetchCityRestaurants(city)));
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        restaurants.push(...result.value);
      } else {
        failedCities.push(batch[index]);
      }
    });
    if (batchIndex < batches.length - 1) {
      await sleep(DELAY_BETWEEN_RESTAURANTS_BATCHES_MS);
    }
  }

  return { restaurants, failedCities };
}

export type RestaurantsListResult = {
  readonly restaurants: WoltRestaurant[];
  readonly failedAreas: string[]; // areas that could not be fetched even after retries
};

export async function getRestaurantsList(): Promise<RestaurantsListResult> {
  const logger = new Logger('wolt:get-restaurants-list');
  try {
    const cities = await getCitiesList();
    const restaurants: WoltRestaurant[] = [];

    // A city can fail on a transient 429/timeout while its neighbours succeed. Retry only the ones that
    // failed, with a growing backoff, so a single flaky response doesn't drop a whole city from the cache.
    let citiesToFetch = cities;
    for (let attempt = 0; attempt <= MAX_CITY_FETCH_RETRIES && citiesToFetch.length; attempt++) {
      if (attempt > 0) {
        logger.warn(`Retrying ${citiesToFetch.length} failed area(s) (attempt ${attempt}/${MAX_CITY_FETCH_RETRIES}): ${citiesToFetch.map((c) => c.areaSlug).join(', ')}`);
        await sleep(DELAY_BETWEEN_CITY_RETRIES_MS * attempt);
      }
      const { restaurants: fetched, failedCities } = await fetchCitiesInBatches(citiesToFetch);
      restaurants.push(...fetched);
      citiesToFetch = failedCities;
    }

    if (citiesToFetch.length) {
      logger.warn(`Could not fetch restaurants for areas after ${MAX_CITY_FETCH_RETRIES} retries: ${citiesToFetch.map((c) => c.areaSlug).join(', ')}`);
    }

    return { restaurants, failedAreas: citiesToFetch.map((c) => c.areaSlug) };
  } catch (err) {
    logger.error(`Failed to fetch restaurants list: ${getErrorMessage(err)}`);
    return { restaurants: [], failedAreas: [] };
  }
}

export async function getAllCities(): Promise<WoltApiCity[]> {
  const result = await axios.get<{ readonly results?: WoltApiCity[] } | null>(CITIES_BASE_URL);
  return result?.data?.results || [];
}

async function getCitiesList(): Promise<WoltCity[]> {
  const logger = new Logger('wolt:get-cities-list');
  try {
    const rawCities = await getAllCities();
    return rawCities
      .filter(({ slug }) => CITIES_SLUGS_SUPPORTED.includes(slug))
      .map(({ slug, location }) => {
        return { areaSlug: slug, lon: location.coordinates[0], lat: location.coordinates[1] };
      });
  } catch (err) {
    logger.error(`Failed to fetch cities list: ${getErrorMessage(err)}`);
    return [];
  }
}
