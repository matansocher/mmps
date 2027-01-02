import { getKnownRestaurants, saveKnownRestaurants, type WoltRestaurant } from '@shared/wolt';
import { RestaurantsService } from './restaurants.service';
import { getRestaurantsList } from './utils';
import { FAILED_AREA_STATUS_MAX_AGE_MS, KNOWN_RESTAURANT_RETENTION_MS, KNOWN_RESTAURANT_SAVE_INTERVAL_MS, STALE_LIST_MAX_AGE_MS, TOO_OLD_LIST_THRESHOLD_MS } from './wolt.config';

vi.mock('@shared/wolt', () => ({ getKnownRestaurants: vi.fn(), saveKnownRestaurants: vi.fn() }));
vi.mock('./utils', () => ({ getRestaurantsList: vi.fn() }));

function restaurant(name: string, area: string): WoltRestaurant {
  return { id: name, name, area, isOnline: true } as WoltRestaurant;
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
    getList.mockResolvedValueOnce({ restaurants: [restaurant('A', 'tel-aviv'), restaurant('B', 'hasharon')], failedAreas: [] });
    await service.refreshRestaurants();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should keep restaurants of areas that failed to load', async () => {
    getList.mockResolvedValueOnce({ restaurants: [restaurant('C', 'tel-aviv')], failedAreas: ['hasharon'] });

    await service.refreshRestaurants();

    expect(await getStatuses()).toEqual({ A: 'missing', B: 'open', C: 'open' });
  });

  it('should keep the previous list when nothing loaded', async () => {
    getList.mockResolvedValueOnce({ restaurants: [], failedAreas: ['tel-aviv', 'hasharon'] });

    await service.refreshRestaurants();

    expect(await getStatuses()).toEqual({ A: 'open', B: 'open' });
  });

  it('should share one refresh between concurrent callers', async () => {
    vi.advanceTimersByTime(TOO_OLD_LIST_THRESHOLD_MS + 1);
    getList.mockResolvedValue({ restaurants: [restaurant('C', 'tel-aviv')], failedAreas: [] });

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

    pending.resolve?.({ restaurants: [restaurant('C', 'tel-aviv')], failedAreas: [] });
    await vi.waitFor(async () => expect(await getStatuses()).toEqual({ A: 'missing', B: 'missing', C: 'open' }));
  });

  it('should wait for a refresh when the list is too old even for searches', async () => {
    vi.advanceTimersByTime(STALE_LIST_MAX_AGE_MS + 1);
    getList.mockResolvedValueOnce({ restaurants: [restaurant('C', 'tel-aviv')], failedAreas: [] });

    const restaurants = await service.getRestaurants({ allowStale: true });

    expect(restaurants.map((r) => r.name)).toContain('C');
  });

  it('should keep a restaurant that a partial response left out, and bring it back once it is listed', async () => {
    getList.mockResolvedValueOnce({ restaurants: [restaurant('B', 'hasharon')], failedAreas: [] });
    await service.refreshRestaurants();
    expect(await getStatuses()).toEqual({ A: 'missing', B: 'open' });
    expect([service.isMissing('A'), service.isMissing('B'), service.isMissing('never-seen')]).toEqual([true, false, true]);

    getList.mockResolvedValueOnce({ restaurants: [restaurant('A', 'tel-aviv'), restaurant('B', 'hasharon')], failedAreas: [] });
    await service.refreshRestaurants();
    expect(await getStatuses()).toEqual({ A: 'open', B: 'open' });
  });

  test.each([
    { case: 'one area fails', restaurants: [restaurant('A', 'tel-aviv')], failedAreas: ['hasharon'], expected: { A: 'open', B: 'missing' } },
    { case: 'every area fails', restaurants: [], failedAreas: ['tel-aviv', 'hasharon'], expected: { A: 'missing', B: 'missing' } },
  ])('should stop reporting old statuses as open when $case for too long', async ({ restaurants, failedAreas, expected }) => {
    vi.advanceTimersByTime(FAILED_AREA_STATUS_MAX_AGE_MS + 1);
    getList.mockResolvedValue({ restaurants, failedAreas });

    await service.refreshRestaurants();

    expect(await getStatuses()).toEqual(expected);
  });

  it('should forget a restaurant that was not listed for the whole retention period', async () => {
    vi.advanceTimersByTime(KNOWN_RESTAURANT_RETENTION_MS + 1);
    getList.mockResolvedValueOnce({ restaurants: [restaurant('B', 'hasharon')], failedAreas: [] });

    await service.refreshRestaurants();

    expect(await getStatuses()).toEqual({ B: 'open' });
  });

  it('should count a restaurant listed in two areas as open when it is open in either', async () => {
    getList.mockResolvedValueOnce({ restaurants: [restaurant('A', 'tel-aviv'), { ...restaurant('A', 'hasharon'), isOnline: false }], failedAreas: [] });

    await service.refreshRestaurants();

    expect((await getStatuses()).A).toEqual('open');
  });

  describe('saved restaurants', () => {
    const savedIds = () => vi.mocked(saveKnownRestaurants).mock.calls.map(([restaurants]) => restaurants.map((r) => r.id));

    it('should know saved restaurants after a restart, as missing until they are listed', async () => {
      const restarted = new RestaurantsService();
      vi.mocked(getKnownRestaurants).mockResolvedValue([{ restaurant: { ...restaurant('Z', 'tel-aviv'), isOnline: false, isMissing: true }, lastSeenAt: Date.now() }]);
      await restarted.loadKnownRestaurants();
      getList.mockResolvedValueOnce({ restaurants: [restaurant('A', 'tel-aviv')], failedAreas: [] });

      expect(await getStatuses(restarted)).toEqual({ A: 'open', Z: 'missing' });
    });

    it('should save new restaurants at once and known ones only after the save interval', async () => {
      const both = { restaurants: [restaurant('A', 'tel-aviv'), restaurant('C', 'tel-aviv')], failedAreas: [] };
      getList.mockResolvedValue(both);
      await service.refreshRestaurants();
      vi.advanceTimersByTime(KNOWN_RESTAURANT_SAVE_INTERVAL_MS + 1);
      await service.refreshRestaurants();

      expect(savedIds()).toEqual([['A', 'B'], ['C'], ['A', 'C']]);
    });

    it('should save again after a failed save, without failing the refresh', async () => {
      const failing = new RestaurantsService();
      vi.mocked(saveKnownRestaurants).mockReset().mockRejectedValueOnce(new Error('mongo down')).mockResolvedValue();
      getList.mockResolvedValue({ restaurants: [restaurant('A', 'tel-aviv')], failedAreas: [] });

      await failing.refreshRestaurants();
      await failing.refreshRestaurants();

      expect(await getStatuses(failing)).toEqual({ A: 'open' });
      expect(savedIds()).toEqual([['A'], ['A']]);
    });
  });
});
