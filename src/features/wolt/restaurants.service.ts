import { getErrorMessage, Logger } from '@core/utils';
import { getKnownRestaurants, type KnownRestaurant, saveKnownRestaurants, type WoltRestaurant } from '@shared/wolt';
import { getRestaurantsList } from './utils';
import { FAILED_AREA_STATUS_MAX_AGE_MS, KNOWN_RESTAURANT_RETENTION_MS, KNOWN_RESTAURANT_SAVE_INTERVAL_MS, STALE_LIST_MAX_AGE_MS, TOO_OLD_LIST_THRESHOLD_MS } from './wolt.config';

type GetRestaurantsOptions = {
  readonly allowStale?: boolean; // answer from a list up to STALE_LIST_MAX_AGE_MS old and refresh it in the background
};

export class RestaurantsService {
  private readonly logger = new Logger('wolt:restaurants');
  // every restaurant seen lately, by venue id - Wolt's responses are sometimes partial, so one that is absent from the latest is kept as missing
  private knownRestaurants = new Map<string, KnownRestaurant>();
  private readonly savedAt = new Map<string, number>();
  private lastUpdated = 0;
  private refreshPromise: Promise<void> | null = null;

  async loadKnownRestaurants(): Promise<void> {
    const knownRestaurants = await getKnownRestaurants();
    for (const known of knownRestaurants) {
      this.knownRestaurants.set(known.restaurant.id, known);
      this.savedAt.set(known.restaurant.id, known.lastSeenAt);
    }
    this.logger.log(`Loaded ${knownRestaurants.length} known restaurants`);
  }

  async getRestaurants({ allowStale = false }: GetRestaurantsOptions = {}): Promise<WoltRestaurant[]> {
    const age = Date.now() - this.lastUpdated;
    if (age > TOO_OLD_LIST_THRESHOLD_MS) {
      const refresh = this.refreshOnce();
      if (!allowStale || age > STALE_LIST_MAX_AGE_MS) {
        await refresh;
      }
    }
    return [...this.knownRestaurants.values()].map(({ restaurant }) => restaurant);
  }

  // whether Wolt's latest list doesn't include the restaurant, so nothing can be said about it being open
  isMissing(restaurantId: string): boolean {
    const known = this.knownRestaurants.get(restaurantId);
    return !known || known.restaurant.isMissing === true;
  }

  // a full refresh takes tens of seconds, so concurrent callers share the one in flight instead of starting their own
  private refreshOnce(): Promise<void> {
    if (!this.refreshPromise) {
      this.refreshPromise = this.refreshRestaurants().finally(() => {
        this.refreshPromise = null;
      });
    }
    return this.refreshPromise;
  }

  async refreshRestaurants(): Promise<void> {
    try {
      const { restaurants, failedAreas } = await getRestaurantsList();
      const now = Date.now();
      // runs even when every area failed, so old statuses still expire
      this.mergeRestaurants(restaurants, new Set(failedAreas), now);
      if (restaurants.length) {
        this.lastUpdated = now;
        // the save must not hold up searches and alerts
        this.saveRestaurants(restaurants, now).catch((err) => this.logger.error(`Failed to save known restaurants: ${getErrorMessage(err)}`));
      }
    } catch (err) {
      this.logger.error(`Failed to refresh restaurants list: ${getErrorMessage(err)}`);
    }
  }

  private mergeRestaurants(fetched: WoltRestaurant[], failedAreas: Set<string>, now: number): void {
    const merged = new Map<string, KnownRestaurant>();
    for (const restaurant of fetched) {
      // a restaurant listed in two areas counts as open when it is open in either
      if (!merged.has(restaurant.id) || restaurant.isOnline) {
        merged.set(restaurant.id, { restaurant, lastSeenAt: now });
      }
    }

    for (const [id, known] of this.knownRestaurants) {
      if (merged.has(id)) continue;
      const age = now - known.lastSeenAt;
      if (age > KNOWN_RESTAURANT_RETENTION_MS) {
        this.savedAt.delete(id);
        continue;
      }
      // a brief failure doesn't change anything, but an old status must not be reported as the current one
      const isStatusUsable = failedAreas.has(known.restaurant.area) && age <= FAILED_AREA_STATUS_MAX_AGE_MS;
      merged.set(id, isStatusUsable ? known : { ...known, restaurant: { ...known.restaurant, isOnline: false, isMissing: true } });
    }
    this.knownRestaurants = merged;
  }

  // the list refreshes every minute or so, far more often than the saved copy needs to
  private async saveRestaurants(restaurants: WoltRestaurant[], now: number): Promise<void> {
    const unsaved = restaurants.filter(({ id }) => now - (this.savedAt.get(id) ?? 0) > KNOWN_RESTAURANT_SAVE_INTERVAL_MS);
    await saveKnownRestaurants(unsaved, new Date(now));
    unsaved.forEach(({ id }) => this.savedAt.set(id, now));
  }
}

const restaurantsService = new RestaurantsService();
export { restaurantsService };
