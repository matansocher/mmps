import { getErrorMessage, Logger } from '@core/utils';
import { getKnownRestaurants, type KnownRestaurant, saveKnownRestaurants, type WoltRestaurant } from '@shared/wolt';
import { RefreshMonitor } from './refresh-monitor';
import { fetchVenueStatuses, getRestaurantFromLink, getRestaurantsByName, getRestaurantsList, hasWoltLink, parseWoltLink, searchRestaurantsOnWolt } from './utils';
import {
  EXTRA_POINTS_REFRESH_INTERVAL_MS,
  KNOWN_RESTAURANT_RETENTION_MS,
  KNOWN_RESTAURANT_SAVE_INTERVAL_MS,
  KNOWN_STATUS_MAX_AGE_MS,
  MAX_STATUS_CHECKS_PER_TICK,
  STALE_LIST_MAX_AGE_MS,
  TOO_OLD_LIST_THRESHOLD_MS,
  WARM_LIST_MAX_AGE_MS,
} from './wolt.config';

type GetRestaurantsOptions = {
  readonly allowStale?: boolean; // answer from a list up to STALE_LIST_MAX_AGE_MS old and refresh it in the background
};

export class RestaurantsService {
  private readonly logger = new Logger('wolt:restaurants');
  private readonly monitor = new RefreshMonitor();
  // every restaurant seen lately, by venue id - Wolt's responses are sometimes partial, so one that is absent from the latest is kept
  private knownRestaurants = new Map<string, KnownRestaurant>();
  private readonly savedAt = new Map<string, number>();
  private lastUpdated = 0;
  private extraPointsUpdated = 0;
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
    return this.listRestaurants();
  }

  // the list with an up to date status for the subscribed restaurants, including ones the latest refresh didn't return
  async getRestaurantsForAlerts(subscribedIds: readonly string[]): Promise<WoltRestaurant[]> {
    await this.getRestaurants();
    await this.refreshStatuses(subscribedIds);
    return this.listRestaurants();
  }

  // the list as searches see it, but with an up to date status for the given restaurants. They keep the last known one if Wolt fails
  async getRestaurantsWithStatuses(ids: readonly string[], timeout?: number): Promise<WoltRestaurant[]> {
    await this.getRestaurants({ allowStale: true });
    await this.refreshStatuses(ids, timeout);
    return this.listRestaurants();
  }

  // refreshes now and then even when nobody waits for an alert, so a search doesn't have to wait for a full refresh
  async keepWarm(): Promise<void> {
    if (Date.now() - this.lastUpdated > WARM_LIST_MAX_AGE_MS) {
      await this.refreshOnce();
    }
  }

  // asks Wolt about a search that no known restaurant matches
  async findOnWolt(searchInput: string): Promise<WoltRestaurant[]> {
    try {
      // Wolt's search also returns loosely related restaurants
      const restaurants = getRestaurantsByName(await this.lookUp(searchInput), searchInput);
      const now = Date.now();
      restaurants.forEach((restaurant) => this.knownRestaurants.set(restaurant.id, { restaurant, lastSeenAt: now }));
      this.saveInBackground(restaurants, now);
      return restaurants;
    } catch (err) {
      this.logger.error(`Failed to look up "${searchInput}" on Wolt: ${getErrorMessage(err)}`);
      return [];
    }
  }

  // whether nothing can be said about the restaurant being open: Wolt didn't list it or report its status lately
  isMissing(restaurantId: string): boolean {
    const known = this.knownRestaurants.get(restaurantId);
    return !known || known.restaurant.isMissing === true;
  }

  async refreshRestaurants(): Promise<void> {
    try {
      const startedAt = Date.now();
      const includeExtraPoints = startedAt - this.extraPointsUpdated > EXTRA_POINTS_REFRESH_INTERVAL_MS;
      const { restaurants, centerCounts } = await getRestaurantsList({ includeExtraPoints });
      const now = Date.now();
      this.monitor.check(centerCounts);
      // runs even when every area failed, so old statuses still expire
      this.mergeRestaurants(restaurants, now);
      if (restaurants.length) {
        this.lastUpdated = now;
        if (includeExtraPoints) this.extraPointsUpdated = startedAt;
        this.saveInBackground(restaurants, now);
      }
    } catch (err) {
      this.logger.error(`Failed to refresh restaurants list: ${getErrorMessage(err)}`);
    }
  }

  private listRestaurants(): WoltRestaurant[] {
    return [...this.knownRestaurants.values()].map(({ restaurant }) => restaurant);
  }

  // a full refresh takes several seconds, so concurrent callers share the one in flight instead of starting their own
  private refreshOnce(): Promise<void> {
    if (!this.refreshPromise) {
      this.refreshPromise = this.refreshRestaurants().finally(() => {
        this.refreshPromise = null;
      });
    }
    return this.refreshPromise;
  }

  private async lookUp(searchInput: string): Promise<WoltRestaurant[]> {
    if (!hasWoltLink(searchInput)) return searchRestaurantsOnWolt(searchInput);
    const link = parseWoltLink(searchInput);
    const restaurant = link && (await getRestaurantFromLink(link));
    return restaurant ? [restaurant] : [];
  }

  private async refreshStatuses(ids: readonly string[], timeout?: number): Promise<void> {
    const now = Date.now();
    const outdated = [...new Set(ids)]
      .map((id) => this.knownRestaurants.get(id))
      .filter((known) => known !== undefined)
      .filter(({ lastSeenAt }) => now - lastSeenAt > TOO_OLD_LIST_THRESHOLD_MS)
      .sort((a, b) => a.lastSeenAt - b.lastSeenAt)
      .slice(0, MAX_STATUS_CHECKS_PER_TICK);
    if (!outdated.length) return;

    try {
      const statuses = await fetchVenueStatuses(
        outdated.map(({ restaurant }) => restaurant.slug),
        timeout,
      );
      outdated.forEach(({ restaurant }, index) => {
        const status = statuses[index];
        // a slug can move to another venue
        if (status?.id !== restaurant.id) return;
        this.knownRestaurants.set(restaurant.id, { restaurant: { ...restaurant, isOnline: status.online, isMissing: false }, lastSeenAt: Date.now() });
      });
    } catch (err) {
      this.logger.warn(`Failed to check the status of ${outdated.length} restaurants: ${getErrorMessage(err)}`);
    }
  }

  private mergeRestaurants(fetched: WoltRestaurant[], now: number): void {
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
      // most refreshes skip the extra points, so being absent from one says little - until the status is too old to report
      merged.set(id, age <= KNOWN_STATUS_MAX_AGE_MS ? known : { ...known, restaurant: { ...known.restaurant, isOnline: false, isMissing: true } });
    }
    this.knownRestaurants = merged;
  }

  // a save must not hold up searches and alerts
  private saveInBackground(restaurants: WoltRestaurant[], now: number): void {
    this.saveRestaurants(restaurants, now).catch((err) => this.logger.error(`Failed to save known restaurants: ${getErrorMessage(err)}`));
  }

  // the list refreshes far more often than the saved copy needs to
  private async saveRestaurants(restaurants: WoltRestaurant[], now: number): Promise<void> {
    const unsaved = restaurants.filter(({ id }) => now - (this.savedAt.get(id) ?? 0) > KNOWN_RESTAURANT_SAVE_INTERVAL_MS);
    await saveKnownRestaurants(unsaved, new Date(now));
    unsaved.forEach(({ id }) => this.savedAt.set(id, now));
  }
}

const restaurantsService = new RestaurantsService();
export { restaurantsService };
