import { getKnownRestaurants, saveKnownRestaurants, type WoltRestaurant } from '@shared/wolt';
import { RestaurantsService } from './restaurants.service';
import { fetchVenueStatuses, getRestaurantFromLink, getRestaurantsList, type RestaurantsListResult, searchRestaurantsOnWolt } from './utils';
import {
  EXTRA_POINTS_REFRESH_INTERVAL_MS,
  KNOWN_RESTAURANT_RETENTION_MS,
  KNOWN_RESTAURANT_SAVE_INTERVAL_MS,
  KNOWN_STATUS_MAX_AGE_MS,
  STALE_LIST_MAX_AGE_MS,
  TOO_OLD_LIST_THRESHOLD_MS,
  WARM_LIST_MAX_AGE_MS,
} from './wolt.config';

vi.mock('@shared/wolt', () => ({ getKnownRestaurants: vi.fn(), saveKnownRestaurants: vi.fn() }));
vi.mock('@services/notifier', () => ({ notify: vi.fn() }));
vi.mock('./utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils')>()),
  fetchVenueStatuses: vi.fn(),
  getRestaurantFromLink: vi.fn(),
  getRestaurantsList: vi.fn(),
  searchRestaurantsOnWolt: vi.fn(),
}));

function restaurant(name: string, area: string): WoltRestaurant {
  return { id: name, slug: name.toLowerCase(), name, area, isOnline: true } as WoltRestaurant;
}

function list(restaurants: WoltRestaurant[]): RestaurantsListResult {
  return { restaurants, centerCounts: new Map() };
}

function getStatus({ isOnline, isMissing }: WoltRestaurant): string {
  if (isMissing) return isOnline ? 'missing but open' : 'missing';
  return isOnline ? 'open' : 'closed';
}

describe('RestaurantsService', () => {
  const getList = vi.mocked(getRestaurantsList);
  let service: RestaurantsService;

  // e.g. { A: 'open', B: 'closed', C: 'missing' }
  async function getStatuses(target = service): Promise<Record<string, string>> {
    const restaurants = await target.getRestaurants({ allowStale: true });
    return Object.fromEntries(restaurants.map((r) => [r.id, getStatus(r)]));
  }

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date('2024-01-01T12:00:00Z') });
    getList.mockReset();
    vi.mocked(getKnownRestaurants).mockReset();
    vi.mocked(saveKnownRestaurants).mockReset().mockResolvedValue();
    service = new RestaurantsService();
    getList.mockResolvedValueOnce(list([restaurant('A', 'tel-aviv'), restaurant('B', 'hasharon')]));
    await service.refreshRestaurants();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should keep restaurants that the latest refresh did not return', async () => {
    getList.mockResolvedValueOnce(list([restaurant('C', 'tel-aviv')]));

    await service.refreshRestaurants();

    expect(await getStatuses()).toEqual({ A: 'open', B: 'open', C: 'open' });
  });

  it('should keep the previous list when nothing loaded', async () => {
    getList.mockResolvedValueOnce(list([]));

    await service.refreshRestaurants();

    expect(await getStatuses()).toEqual({ A: 'open', B: 'open' });
  });

  it('should share one refresh between concurrent callers', async () => {
    vi.advanceTimersByTime(TOO_OLD_LIST_THRESHOLD_MS + 1);
    getList.mockResolvedValue(list([restaurant('C', 'tel-aviv')]));

    const results = await Promise.all([service.getRestaurants(), service.getRestaurants(), service.getRestaurants()]);

    expect(getList).toHaveBeenCalledTimes(2); // beforeEach + one shared refresh
    results.forEach((r) => expect(r.map((x) => x.name)).toContain('C'));
  });

  it('should answer from a stale list and refresh in the background when allowed', async () => {
    vi.advanceTimersByTime(TOO_OLD_LIST_THRESHOLD_MS + 1);
    const pending: { resolve?: (value: Awaited<ReturnType<typeof getRestaurantsList>>) => void } = {};
    getList.mockReturnValueOnce(new Promise((resolve) => (pending.resolve = resolve)));

    const stale = await service.getRestaurants({ allowStale: true });

    expect(stale.map((r) => r.name).sort()).toEqual(['A', 'B']);
    expect(getList).toHaveBeenCalledTimes(2);

    pending.resolve?.(list([restaurant('C', 'tel-aviv')]));
    await vi.waitFor(async () => expect(await getStatuses()).toEqual({ A: 'open', B: 'open', C: 'open' }));
  });

  it('should wait for a refresh when the list is too old even for searches', async () => {
    vi.advanceTimersByTime(STALE_LIST_MAX_AGE_MS + 1);
    getList.mockResolvedValueOnce(list([restaurant('C', 'tel-aviv')]));

    const restaurants = await service.getRestaurants({ allowStale: true });

    expect(restaurants.map((r) => r.name)).toContain('C');
  });

  it('should keep a restaurant that a partial response left out, and bring it back once it is listed', async () => {
    vi.advanceTimersByTime(KNOWN_STATUS_MAX_AGE_MS + 1);
    getList.mockResolvedValueOnce(list([restaurant('B', 'hasharon')]));
    await service.refreshRestaurants();
    expect(await getStatuses()).toEqual({ A: 'missing', B: 'open' });
    expect([service.isMissing('A'), service.isMissing('B'), service.isMissing('never-seen')]).toEqual([true, false, true]);

    getList.mockResolvedValueOnce(list([restaurant('A', 'tel-aviv'), restaurant('B', 'hasharon')]));
    await service.refreshRestaurants();
    expect(await getStatuses()).toEqual({ A: 'open', B: 'open' });
  });

  test.each([
    { case: 'one restaurant is left out', restaurants: [restaurant('A', 'tel-aviv')], expected: { A: 'open', B: 'missing' } },
    { case: 'nothing loads', restaurants: [], expected: { A: 'missing', B: 'missing' } },
  ])('should stop reporting old statuses as open when $case for too long', async ({ restaurants, expected }) => {
    vi.advanceTimersByTime(KNOWN_STATUS_MAX_AGE_MS + 1);
    getList.mockResolvedValue(list(restaurants));

    await service.refreshRestaurants();

    expect(await getStatuses()).toEqual(expected);
  });

  it('should forget a restaurant that was not listed for the whole retention period', async () => {
    vi.advanceTimersByTime(KNOWN_RESTAURANT_RETENTION_MS + 1);
    getList.mockResolvedValueOnce(list([restaurant('B', 'hasharon')]));

    await service.refreshRestaurants();

    expect(await getStatuses()).toEqual({ B: 'open' });
  });

  it('should count a restaurant listed in two areas as open when it is open in either', async () => {
    getList.mockResolvedValueOnce(list([restaurant('A', 'tel-aviv'), { ...restaurant('A', 'hasharon'), isOnline: false }]));

    await service.refreshRestaurants();

    expect((await getStatuses()).A).toEqual('open');
  });

  it('should fetch the extra points only once per interval', async () => {
    getList.mockResolvedValue(list([restaurant('A', 'tel-aviv')]));
    await service.refreshRestaurants();
    vi.advanceTimersByTime(EXTRA_POINTS_REFRESH_INTERVAL_MS + 1);
    await service.refreshRestaurants();

    expect(getList.mock.calls.map(([options]) => options?.includeExtraPoints)).toEqual([true, false, true]);
  });

  it('should refresh to keep warm only when the list got old', async () => {
    getList.mockResolvedValue(list([restaurant('A', 'tel-aviv')]));
    vi.advanceTimersByTime(WARM_LIST_MAX_AGE_MS);
    await service.keepWarm();
    expect(getList).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await service.keepWarm();
    expect(getList).toHaveBeenCalledTimes(2);
  });

  describe('getRestaurantsForAlerts()', () => {
    const checkStatuses = vi.mocked(fetchVenueStatuses);

    beforeEach(() => {
      checkStatuses.mockReset();
      vi.advanceTimersByTime(KNOWN_STATUS_MAX_AGE_MS + 1);
      getList.mockResolvedValue(list([restaurant('A', 'tel-aviv')]));
    });

    it('should check a subscribed restaurant that the refresh did not return', async () => {
      checkStatuses.mockResolvedValue([{ id: 'B', name: 'B', online: true }]);

      const restaurants = await service.getRestaurantsForAlerts(['A', 'B', 'B', 'never-seen']);

      expect(checkStatuses.mock.calls.map(([slugs]) => slugs)).toEqual([['b']]);
      expect(restaurants.map((r) => [r.id, getStatus(r)])).toEqual([
        ['A', 'open'],
        ['B', 'open'],
      ]);
      expect(service.isMissing('B')).toEqual(false);
    });

    test.each([
      { case: 'the check fails', mock: () => checkStatuses.mockRejectedValue(new Error('429')) },
      { case: 'Wolt has no status', mock: () => checkStatuses.mockResolvedValue([null]) },
      { case: 'the slug belongs to another venue now', mock: () => checkStatuses.mockResolvedValue([{ id: 'other', name: 'B', online: true }]) },
    ])('should not report it as open when $case', async ({ mock }) => {
      mock();

      const restaurants = await service.getRestaurantsForAlerts(['B']);

      expect(restaurants.filter((r) => r.id === 'B').map(getStatus)).toEqual(['missing']);
    });
  });

  describe('getRestaurantsWithStatuses()', () => {
    const checkStatuses = vi.mocked(fetchVenueStatuses);

    beforeEach(() => {
      checkStatuses.mockReset().mockResolvedValue([{ id: 'A', name: 'A', online: false }]);
      getList.mockReturnValue(new Promise(() => {})); // a refresh that is still running
    });

    it('should check the given restaurants without waiting for the full refresh', async () => {
      vi.advanceTimersByTime(TOO_OLD_LIST_THRESHOLD_MS + 1);

      const restaurants = await service.getRestaurantsWithStatuses(['A'], 6000);

      expect(checkStatuses).toHaveBeenCalledWith(['a'], 6000);
      expect(Object.fromEntries(restaurants.map((r) => [r.id, getStatus(r)]))).toEqual({ A: 'closed', B: 'open' });
    });

    it('should trust a status that was just refreshed', async () => {
      await service.getRestaurantsWithStatuses(['A']);

      expect(checkStatuses).not.toHaveBeenCalled();
    });

    it('should keep the last known status when the check fails', async () => {
      vi.advanceTimersByTime(TOO_OLD_LIST_THRESHOLD_MS + 1);
      checkStatuses.mockRejectedValue(new Error('timeout'));

      expect((await service.getRestaurantsWithStatuses(['A'])).map(getStatus)).toEqual(['open', 'open']);
    });
  });

  describe('findOnWolt()', () => {
    it('should remember only the results that match the search by name', async () => {
      vi.mocked(searchRestaurantsOnWolt).mockResolvedValue([restaurant('Humongous', 'hasharon'), restaurant('Wolt Market', 'hasharon')]);

      expect((await service.findOnWolt('humongous')).map((r) => r.id)).toEqual(['Humongous']);

      expect(await getStatuses()).toEqual({ A: 'open', B: 'open', Humongous: 'open' });
      expect(vi.mocked(saveKnownRestaurants).mock.lastCall?.[0].map((r) => r.id)).toEqual(['Humongous']);
    });

    it('should look up a link by its slug, and skip links outside Israel', async () => {
      vi.mocked(getRestaurantFromLink).mockReset().mockResolvedValue(restaurant('Joya', 'haifa'));

      expect((await service.findOnWolt('https://wolt.com/he/isr/haifa/restaurant/joya')).map((r) => r.id)).toEqual(['Joya']);
      expect(getRestaurantFromLink).toHaveBeenCalledWith({ area: 'haifa', slug: 'joya' });

      expect(await service.findOnWolt('https://wolt.com/en/fin/helsinki/restaurant/joya')).toEqual([]);
      expect(getRestaurantFromLink).toHaveBeenCalledTimes(1);
    });

    it('should find nothing when Wolt fails', async () => {
      vi.mocked(searchRestaurantsOnWolt).mockRejectedValue(new Error('timeout'));

      expect(await service.findOnWolt('humongous')).toEqual([]);
    });
  });

  describe('saved restaurants', () => {
    const savedIds = () => vi.mocked(saveKnownRestaurants).mock.calls.map(([restaurants]) => restaurants.map((r) => r.id));

    it('should know saved restaurants after a restart, as missing until they are listed', async () => {
      const restarted = new RestaurantsService();
      vi.mocked(getKnownRestaurants).mockResolvedValue([{ restaurant: { ...restaurant('Z', 'tel-aviv'), isOnline: false, isMissing: true }, lastSeenAt: Date.now() }]);
      await restarted.loadKnownRestaurants();
      getList.mockResolvedValueOnce(list([restaurant('A', 'tel-aviv')]));

      expect(await getStatuses(restarted)).toEqual({ A: 'open', Z: 'missing' });
    });

    it('should save new restaurants at once and known ones only after the save interval', async () => {
      const both = list([restaurant('A', 'tel-aviv'), restaurant('C', 'tel-aviv')]);
      getList.mockResolvedValue(both);
      await service.refreshRestaurants();
      vi.advanceTimersByTime(KNOWN_RESTAURANT_SAVE_INTERVAL_MS + 1);
      await service.refreshRestaurants();

      expect(savedIds()).toEqual([['A', 'B'], ['C'], ['A', 'C']]);
    });

    it('should save again after a failed save, without failing the refresh', async () => {
      const failing = new RestaurantsService();
      vi.mocked(saveKnownRestaurants).mockReset().mockRejectedValueOnce(new Error('mongo down')).mockResolvedValue();
      getList.mockResolvedValue(list([restaurant('A', 'tel-aviv')]));

      await failing.refreshRestaurants();
      await failing.refreshRestaurants();

      expect(await getStatuses(failing)).toEqual({ A: 'open' });
      expect(savedIds()).toEqual([['A'], ['A']]);
    });
  });
});
