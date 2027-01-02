import axios from 'axios';
import { chunk, getErrorMessage, Logger, sleep } from '@core/utils';
import type { WoltRestaurant } from '@shared/wolt';
import {
  CITIES_BASE_URL,
  DELAY_BETWEEN_CITY_RETRIES_MS,
  DELAY_BETWEEN_RESTAURANTS_BATCHES_MS,
  MAX_CITY_FETCH_RETRIES,
  MAX_CONCURRENT_RESTAURANTS_REQUESTS,
  RESTAURANT_LINK_BASE_URL,
  SUPPORTED_CITIES,
} from '../wolt.config';
import { fetchRestaurantItems, fetchVenueStatuses, searchItems, type WoltApiItem, type WoltPoint } from './wolt-client';

const logger = new Logger('wolt:get-restaurants-list');

type WoltCity = WoltPoint & {
  readonly areaSlug: string;
  readonly extraPoints: readonly WoltPoint[]; // places the restaurants near the city center don't cover
};

type WoltApiCity = {
  readonly slug: string;
  readonly country_code_alpha2?: string;
  readonly location: { readonly coordinates: readonly [number, number] }; // Format: [lon, lat]
};

export function buildRestaurantLink(area: string, slug: string): string {
  return RESTAURANT_LINK_BASE_URL.replace('{area}', area).replace('{slug}', slug);
}

// malformed items are skipped instead of failing the whole city, and the same venue can appear more than once
function toRestaurants(items: readonly WoltApiItem[], area: string): WoltRestaurant[] {
  const restaurants = new Map<string, WoltRestaurant>();
  for (const { title, image, venue } of items) {
    if (!venue?.id || !title || restaurants.has(venue.id)) continue;
    const { id, online: isOnline, slug, tags, price_range: priceRange, rating, estimate, estimate_range: estimateRange, short_description: shortDescription } = venue;
    restaurants.set(id, {
      id,
      name: title,
      isOnline,
      slug,
      area,
      photo: image?.url,
      link: buildRestaurantLink(area, slug),
      tags: Array.isArray(tags) ? tags : undefined,
      priceRange: typeof priceRange === 'number' ? priceRange : undefined,
      rating: rating && typeof rating.score === 'number' ? rating.score : undefined,
      estimateMinutes: typeof estimate === 'number' ? estimate : undefined,
      estimateRange: typeof estimateRange === 'string' && estimateRange ? estimateRange : undefined,
      shortDescription: typeof shortDescription === 'string' ? shortDescription : undefined,
    });
  }
  return [...restaurants.values()];
}

type CityRestaurants = {
  readonly restaurants: WoltRestaurant[];
  readonly centerCount: number;
};

async function fetchCityRestaurants({ areaSlug, lat, lon, extraPoints }: WoltCity, includeExtraPoints: boolean): Promise<CityRestaurants> {
  const [centerItems, ...extraItems] = await fetchRestaurantItems([{ lat, lon }, ...(includeExtraPoints ? extraPoints : [])]);
  const centerCount = toRestaurants(centerItems ?? [], areaSlug).length;
  // an error page or a changed layout
  if (!centerCount) {
    throw new Error(`No restaurants found in the response for ${areaSlug}`);
  }
  const failedPoints = extraItems.filter((items) => !items).length;
  if (failedPoints) {
    logger.warn(`Could not fetch ${failedPoints}/${extraItems.length} extra points for ${areaSlug}`);
  }
  return {
    restaurants: toRestaurants(
      [centerItems, ...extraItems].flatMap((items) => items ?? []),
      areaSlug,
    ),
    centerCount,
  };
}

type CitiesFetchResult = {
  readonly fetched: ReadonlyMap<string, CityRestaurants>;
  readonly failedCities: WoltCity[];
};

// Both the relay (Apps Script serializes invocations) and Wolt's edge (429s on bursts) choke when all
// cities are requested at once, so walk through them in small batches.
async function fetchCitiesInBatches(cities: WoltCity[], includeExtraPoints: boolean): Promise<CitiesFetchResult> {
  const fetched = new Map<string, CityRestaurants>();
  const failedCities: WoltCity[] = [];

  const batches = chunk(cities, MAX_CONCURRENT_RESTAURANTS_REQUESTS);
  for (const [batchIndex, batch] of batches.entries()) {
    const results = await Promise.allSettled(batch.map((city) => fetchCityRestaurants(city, includeExtraPoints)));
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        fetched.set(batch[index].areaSlug, result.value);
      } else {
        logger.warn(`Failed to fetch ${batch[index].areaSlug}: ${getErrorMessage(result.reason)}`);
        failedCities.push(batch[index]);
      }
    });
    if (batchIndex < batches.length - 1) {
      await sleep(DELAY_BETWEEN_RESTAURANTS_BATCHES_MS);
    }
  }

  return { fetched, failedCities };
}

export type RestaurantsListResult = {
  readonly restaurants: WoltRestaurant[];
  readonly centerCounts: ReadonlyMap<string, number | null>; // restaurants listed for each city center, null when it failed even after retries
};

export async function getRestaurantsList({ includeExtraPoints = true } = {}): Promise<RestaurantsListResult> {
  const restaurants: WoltRestaurant[] = [];
  const centerCounts = new Map<string, number | null>(SUPPORTED_CITIES.map(({ areaSlug }) => [areaSlug, null]));

  // A city can fail on a transient 429/timeout while its neighbours succeed. Retry only the ones that
  // failed, with a growing backoff, so a single flaky response doesn't drop a whole city from the cache.
  let citiesToFetch: WoltCity[] = SUPPORTED_CITIES;
  for (let attempt = 0; attempt <= MAX_CITY_FETCH_RETRIES && citiesToFetch.length; attempt++) {
    if (attempt > 0) {
      logger.warn(`Retrying ${citiesToFetch.length} failed area(s) (attempt ${attempt}/${MAX_CITY_FETCH_RETRIES}): ${citiesToFetch.map((c) => c.areaSlug).join(', ')}`);
      await sleep(DELAY_BETWEEN_CITY_RETRIES_MS * attempt);
    }
    const { fetched, failedCities } = await fetchCitiesInBatches(citiesToFetch, includeExtraPoints);
    for (const [areaSlug, city] of fetched) {
      restaurants.push(...city.restaurants);
      centerCounts.set(areaSlug, city.centerCount);
    }
    citiesToFetch = failedCities;
  }

  if (citiesToFetch.length) {
    logger.warn(`Could not fetch restaurants for areas after ${MAX_CITY_FETCH_RETRIES} retries: ${citiesToFetch.map((c) => c.areaSlug).join(', ')}`);
  }

  return { restaurants, centerCounts };
}

// Wolt's own search, for restaurants that none of the lists include
export async function searchRestaurantsOnWolt(query: string): Promise<WoltRestaurant[]> {
  const results = await searchItems(query, SUPPORTED_CITIES);
  const restaurants = results.flatMap((items, index) => toRestaurants(items ?? [], SUPPORTED_CITIES[index].areaSlug));
  return [...new Map(restaurants.map((restaurant) => [restaurant.id, restaurant])).values()];
}

export async function getRestaurantFromLink({ area, slug }: { readonly area: string; readonly slug: string }): Promise<WoltRestaurant | null> {
  const [status] = await fetchVenueStatuses([slug]);
  return status && { id: status.id, name: status.name, isOnline: status.online, slug, area, link: buildRestaurantLink(area, slug) };
}

export async function getAllCities(): Promise<WoltApiCity[]> {
  const result = await axios.get<{ readonly results?: WoltApiCity[] } | null>(CITIES_BASE_URL);
  return result?.data?.results || [];
}
