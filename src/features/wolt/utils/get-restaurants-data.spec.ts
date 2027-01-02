import axios from 'axios';
import { SUPPORTED_CITIES } from '../wolt.config';
import { getRestaurantsList } from './get-restaurants-data';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('@core/utils', async (importOriginal) => ({ ...(await importOriginal<typeof import('@core/utils')>()), sleep: vi.fn() }));

function slugFromUrl(url: string): string {
  const lat = Number(new URL(url).searchParams.get('lat'));
  return SUPPORTED_CITIES.find((city) => city.lat === lat)?.areaSlug ?? '';
}

function restaurantsResponse(slug: string) {
  return { data: { sections: [{}, { items: [{ title: `${slug}-place`, image: { url: 'img' }, venue: { id: slug, online: true, slug } }] }] } };
}

function getFailedAreas(centerCounts: ReadonlyMap<string, number | null>): string[] {
  return [...centerCounts].filter(([, count]) => count === null).map(([area]) => area);
}

describe('getRestaurantsList()', () => {
  const get = vi.mocked(axios.get);
  let inFlight = 0;
  let maxInFlight = 0;

  function mockRestaurants(handler: (slug: string) => Promise<unknown>) {
    get.mockImplementation(async (url: string) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        await new Promise((resolve) => setTimeout(resolve, 1));
        return await handler(slugFromUrl(url));
      } finally {
        inFlight--;
      }
    });
  }

  beforeEach(() => {
    delete process.env.WOLT_RELAY_URL;
    get.mockReset();
    inFlight = 0;
    maxInFlight = 0;
  });

  it('should fetch only supported cities, never more than 2 at a time', async () => {
    mockRestaurants(async (slug) => restaurantsResponse(slug));

    const { restaurants, centerCounts } = await getRestaurantsList({ includeExtraPoints: false });

    expect(restaurants.map((r) => r.area).sort()).toEqual(['hasharon', 'petah-tikva', 'tel-aviv']);
    expect(getFailedAreas(centerCounts)).toEqual([]);
    expect(maxInFlight).toBeLessThanOrEqual(2);
    expect(get).toHaveBeenCalledTimes(3); // no extra request for the cities themselves
  });

  it('should keep the other cities when one city keeps failing', async () => {
    const attempts: Record<string, number> = {};
    mockRestaurants(async (slug) => {
      attempts[slug] = (attempts[slug] ?? 0) + 1;
      if (slug === 'hasharon') throw new Error('429');
      return restaurantsResponse(slug);
    });

    const { restaurants, centerCounts } = await getRestaurantsList({ includeExtraPoints: false });

    expect(restaurants.map((r) => r.area).sort()).toEqual(['petah-tikva', 'tel-aviv']);
    expect(getFailedAreas(centerCounts)).toEqual(['hasharon']);
    expect(attempts).toEqual({ 'tel-aviv': 1, hasharon: 3, 'petah-tikva': 1 });
  });

  it('should recover a city after a transient failure', async () => {
    let failedOnce = false;
    mockRestaurants(async (slug) => {
      if (slug === 'tel-aviv' && !failedOnce) {
        failedOnce = true;
        throw new Error('timeout');
      }
      return restaurantsResponse(slug);
    });

    const { restaurants, centerCounts } = await getRestaurantsList({ includeExtraPoints: false });

    expect(restaurants.map((r) => r.area).sort()).toEqual(['hasharon', 'petah-tikva', 'tel-aviv']);
    expect(getFailedAreas(centerCounts)).toEqual([]);
  });

  it('should parse the rating, delivery time range and price', async () => {
    mockRestaurants(async (slug) => ({
      data: {
        sections: [
          {},
          { items: [{ title: `${slug}-place`, image: { url: 'img' }, venue: { id: slug, online: true, slug, rating: { score: 8.4 }, estimate: 20, estimate_range: '15-25', price_range: 2 } }] },
        ],
      },
    }));

    const { restaurants } = await getRestaurantsList({ includeExtraPoints: false });

    expect(restaurants[0]).toEqual(expect.objectContaining({ rating: 8.4, estimateMinutes: 20, estimateRange: '15-25', priceRange: 2 }));
  });

  it('should find the venues in whichever section holds them, and dedupe repeats', async () => {
    const venue = (id: string) => ({ title: `${id}-place`, image: { url: 'img' }, venue: { id, online: true, slug: id } });
    mockRestaurants(async (slug) => ({ data: { sections: [{ items: [venue(slug)] }, { items: [{ title: 'banner', link: {} }] }, { items: [venue(slug), venue(`${slug}-2`)] }] } }));

    const { restaurants, centerCounts } = await getRestaurantsList({ includeExtraPoints: false });

    expect(restaurants.map((r) => r.id).sort()).toEqual(['hasharon', 'hasharon-2', 'petah-tikva', 'petah-tikva-2', 'tel-aviv', 'tel-aviv-2']);
    expect(getFailedAreas(centerCounts)).toEqual([]);
  });

  it('should skip malformed items instead of failing the city', async () => {
    mockRestaurants(async (slug) => ({
      data: { sections: [{ items: [{ title: 'no venue' }, { venue: { id: 'no-title' } }, { title: `${slug}-place`, venue: { id: slug, online: false, slug } }] }] },
    }));

    const { restaurants, centerCounts } = await getRestaurantsList({ includeExtraPoints: false });

    expect(restaurants.map((r) => r.id).sort()).toEqual(['hasharon', 'petah-tikva', 'tel-aviv']);
    expect(restaurants[0].photo).toBeUndefined();
    expect(getFailedAreas(centerCounts)).toEqual([]);
  });

  test.each([
    { case: 'an error page', data: '<html>Service unavailable</html>' },
    { case: 'no sections', data: { error: 'quota exceeded' } },
    { case: 'sections without venues', data: { sections: [{}, { items: [{ title: 'banner' }] }] } },
  ])('should report the city as failed for $case, so its cached restaurants are kept', async ({ data }) => {
    mockRestaurants(async (slug) => (slug === 'hasharon' ? { data } : restaurantsResponse(slug)));

    const { restaurants, centerCounts } = await getRestaurantsList({ includeExtraPoints: false });

    expect(restaurants.map((r) => r.area).sort()).toEqual(['petah-tikva', 'tel-aviv']);
    expect(getFailedAreas(centerCounts)).toEqual(['hasharon']);
  });

  it('should add the restaurants around the extra points, but count only the center', async () => {
    const [{ extraPoints }] = SUPPORTED_CITIES;
    get.mockImplementation(async (url: string) => {
      const lat = new URL(url).searchParams.get('lat');
      if (lat === `${extraPoints[0].lat}`) throw new Error('429');
      return restaurantsResponse(`${lat}`);
    });

    const { restaurants, centerCounts } = await getRestaurantsList();

    const pointsCount = SUPPORTED_CITIES.reduce((sum, city) => sum + 1 + city.extraPoints.length, 0);
    expect(restaurants).toHaveLength(pointsCount - 1);
    expect(Object.fromEntries(centerCounts)).toEqual({ 'tel-aviv': 1, hasharon: 1, 'petah-tikva': 1 });
  });
});
