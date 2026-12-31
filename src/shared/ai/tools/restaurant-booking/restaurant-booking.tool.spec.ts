import { searchTabitRestaurants } from '@services/tabit';
import type { TabitRestaurant } from '@services/tabit';
import { getSavedRestaurant, removeSavedRestaurant, saveRestaurant } from '@shared/restaurants';
import type { SavedRestaurant } from '@shared/restaurants';
import { restaurantBookingTool } from './restaurant-booking.tool';

vi.mock('@services/tabit', async (importOriginal) => ({ ...(await importOriginal<typeof import('@services/tabit')>()), searchTabitRestaurants: vi.fn() }));
vi.mock('@shared/restaurants', () => ({ getSavedRestaurant: vi.fn(), removeSavedRestaurant: vi.fn(), saveRestaurant: vi.fn() }));

const TABIT_ID = '60ab7a96e463ba173196d5ce';
const ONTOPO_URL = 'https://ontopo.com/he/il/page/68676580';
const TABLE = { date: '2027-01-04', time: '20:00', partySize: 2 };
const DOK: TabitRestaurant = {
  id: TABIT_ID,
  name: 'DOK',
  city: 'תל אביב',
  onlineBooking: true,
  creditCard: 'required',
  tables: [
    { time: '20:00', status: 'available' },
    { time: '20:30', status: 'waitlist' },
  ],
};
const DORIAN: TabitRestaurant = { ...DOK, id: '0123456789abcdef01234567', name: 'Dorian' };

type ToolInput = Parameters<typeof restaurantBookingTool.invoke>[0];

async function run(input: ToolInput) {
  return JSON.parse(String(await restaurantBookingTool.invoke(input)));
}

function savedAs(data: Pick<SavedRestaurant, 'title' | 'platform' | 'restaurantId'>): void {
  vi.mocked(getSavedRestaurant).mockResolvedValue({ name: 'saved', updatedAt: new Date(), ...data });
}

describe('restaurantBookingTool', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: new Date('2026-12-31T12:00:00Z') });
    vi.mocked(getSavedRestaurant).mockResolvedValue(null);
    vi.mocked(searchTabitRestaurants).mockResolvedValue([DOK, DORIAN]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('find', () => {
    it('should return the status of the requested time, other times and a link', async () => {
      const { restaurants } = await run({ action: 'find', names: ['DOK'], ...TABLE });

      expect(restaurants).toHaveLength(2);
      expect(restaurants[0]).toMatchObject({ tabitId: TABIT_ID, requestedTime: 'available', creditCard: 'required', otherTimes: [{ time: '20:30', status: 'waitlist' }] });
      expect(restaurants[0].bookingLink).toContain(`orgId=${TABIT_ID}`);
    });

    it('should say so when the requested time is taken', async () => {
      const { restaurants } = await run({ action: 'find', names: ['DOK'], ...TABLE, time: '20:15' });

      expect(restaurants[0].requestedTime).toEqual('unavailable');
    });

    it('should give no link to a restaurant without online booking', async () => {
      vi.mocked(searchTabitRestaurants).mockResolvedValue([{ ...DOK, onlineBooking: false }]);

      expect((await run({ action: 'find', names: ['DOK'], ...TABLE })).restaurants[0]).not.toHaveProperty('bookingLink');
    });

    it('should return only the saved Tabit restaurant', async () => {
      savedAs({ title: 'DOK', platform: 'tabit', restaurantId: TABIT_ID });

      const result = await run({ action: 'find', names: ['דוק'], ...TABLE });

      expect(result.saved).toEqual(true);
      expect(result.restaurants).toEqual([expect.objectContaining({ tabitId: TABIT_ID })]);
    });

    it('should link to a saved Ontopo restaurant without searching', async () => {
      savedAs({ title: 'קולקטיב הוד השרון', platform: 'ontopo', restaurantId: '68676580' });

      const { restaurants } = await run({ action: 'find', names: ['קולקטיב'], ...TABLE });

      expect(restaurants[0]).toMatchObject({ title: 'קולקטיב הוד השרון', bookingLink: `${ONTOPO_URL}?date=20270104&time=2000&size=2` });
      expect(searchTabitRestaurants).not.toHaveBeenCalled();
    });

    test.each([
      { case: 'the party size is missing', table: { ...TABLE, partySize: undefined }, error: 'Ask the user' },
      { case: 'the time has passed in Israel', table: { ...TABLE, date: '2026-12-31', time: '13:59' }, error: 'in the past' },
      { case: 'the date does not exist', table: { ...TABLE, date: '2027-13-01' }, error: 'not a real date' },
    ])('should refuse when $case', async ({ table, error }) => {
      expect((await run({ action: 'find', names: ['DOK'], ...table })).error).toContain(error);
      expect(searchTabitRestaurants).not.toHaveBeenCalled();
    });

    it('should let request errors reach the retry middleware', async () => {
      vi.mocked(searchTabitRestaurants).mockRejectedValue(new Error('timeout'));

      await expect(restaurantBookingTool.invoke({ action: 'find', names: ['DOK'], ...TABLE })).rejects.toThrow('timeout');
    });
  });

  describe('ontopo_link', () => {
    it('should build the link from the page address', async () => {
      const { restaurants } = await run({ action: 'ontopo_link', names: ['קולקטיב'], ontopoUrl: ONTOPO_URL, ...TABLE });

      expect(restaurants[0].bookingLink).toEqual(`${ONTOPO_URL}?date=20270104&time=2000&size=2`);
    });

    it('should refuse an address that is not an Ontopo page', async () => {
      expect((await run({ action: 'ontopo_link', names: ['קולקטיב'], ontopoUrl: 'https://example.com/page/1', ...TABLE })).success).toEqual(false);
    });
  });

  describe('save and forget', () => {
    test.each([
      { platform: 'ontopo', input: { ontopoUrl: ONTOPO_URL }, restaurantId: '68676580' },
      { platform: 'tabit', input: { tabitId: TABIT_ID }, restaurantId: TABIT_ID },
    ])('should save a restaurant from $platform', async ({ platform, input, restaurantId }) => {
      expect((await run({ action: 'save', names: ['a', 'b'], title: 'Title', ...input })).success).toEqual(true);
      expect(saveRestaurant).toHaveBeenCalledWith(['a', 'b'], { title: 'Title', platform, restaurantId });
    });

    it('should refuse to save without a valid restaurant', async () => {
      expect((await run({ action: 'save', names: ['a'], title: 'Title', tabitId: 'made-up' })).success).toEqual(false);
      expect(saveRestaurant).not.toHaveBeenCalled();
    });

    it('should say when there was nothing to forget', async () => {
      vi.mocked(removeSavedRestaurant).mockResolvedValue({ acknowledged: true, deletedCount: 0 });

      expect((await run({ action: 'forget', names: ['a'] })).success).toEqual(false);
    });
  });
});
