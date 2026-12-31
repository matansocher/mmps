import axios from 'axios';
import { buildTabitBookingLink, searchTabitRestaurants } from './api';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));

const REQUEST = { date: '2027-01-04', time: '20:00', partySize: 2 };
const DOK = { _id: 'dok', name: 'DOK', city: 'תל אביב', address: 'אבן גבירול 27', phone: '036068656', reservation: { method: 'onlineBooking' } };

type SearchParams = { readonly q: string; readonly booking?: string };

const CARD_CONFIG = { future_reservation: { deposit_request: { enabled: true, min_group_size: 1 } } };

function mockSearch(respond: (params: SearchParams) => readonly unknown[], getConfig: () => unknown = () => CARD_CONFIG): void {
  vi.mocked(axios.get).mockImplementation(async (url, config) => ({ data: url.endsWith('/configuration') ? getConfig() : { organizations: respond(config?.params as SearchParams) } }));
}

describe('tabit api', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('searchTabitRestaurants()', () => {
    it('should return the tables in order, in Israel time', async () => {
      const slots = [
        { timestamp: '2027-01-04T18:30:00.000Z', pending: true },
        { timestamp: '2027-01-04T17:30:00.000Z', standby: true },
        { timestamp: '2027-01-04T18:00:00.000Z', standby: false, pending: false },
      ];
      mockSearch(({ booking }) => [booking ? { ...DOK, time_slots: slots } : DOK]);

      const result = await searchTabitRestaurants(['DOK'], REQUEST);

      expect(result).toEqual([
        {
          id: 'dok',
          name: 'DOK',
          city: 'תל אביב',
          address: 'אבן גבירול 27',
          phone: '036068656',
          onlineBooking: true,
          tables: [
            { time: '19:30', status: 'waitlist' },
            { time: '20:00', status: 'available' },
            { time: '20:30', status: 'needs_approval' },
          ],
          creditCard: 'required',
        },
      ]);
    });

    it('should ask for the time in UTC and the party size as text', async () => {
      mockSearch(() => []);

      await searchTabitRestaurants(['DOK'], REQUEST);

      expect(vi.mocked(axios.get).mock.calls.map(([, config]) => config?.params)).toContainEqual({ q: 'DOK', booking: '{"timestamp":"2027-01-04T18:00:00.000Z","seats_count":"2"}' });
    });

    it('should keep a restaurant that has nothing free', async () => {
      mockSearch(({ booking }) => (booking ? [] : [DOK]));

      expect(await searchTabitRestaurants(['DOK'], REQUEST)).toEqual([expect.objectContaining({ id: 'dok', tables: [] })]);
    });

    it('should list a restaurant once when two spellings find it', async () => {
      mockSearch(() => [DOK]);

      expect(await searchTabitRestaurants(['דוק', 'DOK'], REQUEST)).toHaveLength(1);
    });
  });

  it('should still return the restaurant when its card settings fail to load', async () => {
    mockSearch(
      () => [DOK],
      () => {
        throw new Error('timeout');
      },
    );

    expect(await searchTabitRestaurants(['DOK'], REQUEST)).toEqual([expect.objectContaining({ id: 'dok', creditCard: 'unknown' })]);
  });

  describe('buildTabitBookingLink()', () => {
    // The first two after-midnight cases are the examples in https://tabitisrael.co.il/llms.txt
    test.each([
      { case: 'winter time', date: '2026-11-05', time: '20:00', expected: '2026-11-05T18:00:00.000Z' },
      { case: 'summer time', date: '2027-07-05', time: '20:00', expected: '2027-07-05T17:00:00.000Z' },
      { case: 'after midnight', date: '2026-11-28', time: '00:30', expected: '2026-11-26T22:30:00.000Z' },
      { case: '01:00', date: '2026-11-07', time: '01:00', expected: '2026-11-05T23:00:00.000Z' },
      { case: 'after midnight on the first of the month', date: '2027-01-01', time: '04:59', expected: '2026-12-31T02:59:00.000Z' },
      { case: '05:00, which is the same day again', date: '2027-01-01', time: '05:00', expected: '2027-01-01T03:00:00.000Z' },
    ])('should use the right timestamp for $case', ({ date, time, expected }) => {
      const { origin, pathname, searchParams } = new URL(buildTabitBookingLink('0123456789abcdef01234567', { date, time, partySize: 4 }));

      expect(origin + pathname).toEqual('https://tabitisrael.co.il/online-reservations/create-reservation');
      expect(Object.fromEntries(searchParams)).toEqual({ orgId: '0123456789abcdef01234567', timestamp: expected, seats_count: '4', createReservation: 'true', source: 'ai-agent' });
    });
  });
});
