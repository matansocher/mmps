import type { UpdateResult } from 'mongodb';
import { getHotelName, getHotelPrice } from '@services/booking';
import { createWatch, getActiveWatchesByChatId, getWatch, removeWatch } from '@shared/hotel-watcher';
import type { HotelWatch } from '@shared/hotel-watcher';
import { hotelWatcherTool } from './hotel-watcher.tool';

vi.mock('@core/config', async (importOriginal) => ({ ...(await importOriginal<typeof import('@core/config')>()), MY_USER_ID: 1 }));
vi.mock('@services/booking', async (importOriginal) => ({ ...(await importOriginal<typeof import('@services/booking')>()), getHotelName: vi.fn(), getHotelPrice: vi.fn() }));
vi.mock('@shared/hotel-watcher', () => ({ createWatch: vi.fn(), getActiveWatchesByChatId: vi.fn(), getWatch: vi.fn(), removeWatch: vi.fn() }));

const HOTEL_URL = 'https://www.booking.com/hotel/gr/test.html?dest_id=777&dest_type=hotel';
const STAY_URL = `${HOTEL_URL}&checkin=2026-09-01&checkout=2026-09-03`;
const STAY = { checkinDate: '2026-09-01', checkoutDate: '2026-09-03' };

type ToolInput = { readonly action: 'add' | 'remove' | 'list'; readonly url?: string; readonly hotelId?: string; readonly checkinDate?: string; readonly checkoutDate?: string };

async function run(input: ToolInput) {
  return JSON.parse(await hotelWatcherTool.invoke(input));
}

describe('hotelWatcherTool', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getWatch).mockResolvedValue(null);
    vi.mocked(getHotelPrice).mockResolvedValue({ hotelId: '777', price: 1000, currency: 'ILS', ...STAY });
    vi.mocked(getHotelName).mockResolvedValue('Test Hotel');
  });

  describe('add', () => {
    it('should store the current price as the baseline, with the default occupancy', async () => {
      const result = await run({ action: 'add', url: STAY_URL });

      expect(result.success).toEqual(true);
      expect(createWatch).toHaveBeenCalledWith({ chatId: 1, hotelId: '777', hotelName: 'Test Hotel', url: STAY_URL, ...STAY, adults: 2, roomQty: 1, currency: 'ILS', lastPrice: 1000 });
    });

    it('should price and store the occupancy from the url', async () => {
      await run({ action: 'add', url: `${STAY_URL}&group_adults=4&no_rooms=2` });

      expect(vi.mocked(getHotelPrice).mock.calls[0][0]).toMatchObject({ adults: 4, roomQty: 2 });
      expect(vi.mocked(createWatch).mock.calls[0][0]).toMatchObject({ adults: 4, roomQty: 2 });
    });

    it('should still add the watch when the hotel name lookup fails', async () => {
      vi.mocked(getHotelName).mockRejectedValue(new Error('429'));

      expect((await run({ action: 'add', url: STAY_URL })).success).toEqual(true);
      expect(vi.mocked(createWatch).mock.calls[0][0].hotelName).toEqual(null);
    });

    test.each([
      { case: 'there is no url', url: undefined },
      { case: 'the url has no dates', url: HOTEL_URL },
      { case: 'the url is not a hotel page', url: 'https://example.com' },
    ])('should refuse when $case', async ({ url }) => {
      expect((await run({ action: 'add', url })).success).toEqual(false);
      expect(createWatch).not.toHaveBeenCalled();
    });

    it('should refuse a stay that is already watched', async () => {
      vi.mocked(getWatch).mockResolvedValue({ hotelName: 'Test Hotel' } as HotelWatch);

      expect((await run({ action: 'add', url: STAY_URL })).error).toContain('Already watching Test Hotel');
      expect(createWatch).not.toHaveBeenCalled();
    });

    it('should refuse a stay without availability, since there is no baseline to compare with', async () => {
      vi.mocked(getHotelPrice).mockResolvedValue(null);

      expect((await run({ action: 'add', url: STAY_URL })).error).toContain('No availability');
      expect(createWatch).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    test.each([
      { case: 'the ids returned by list', input: { hotelId: '777', ...STAY } },
      { case: 'a url', input: { url: STAY_URL } },
    ])('should remove the matching stay by $case', async ({ input }) => {
      vi.mocked(removeWatch).mockResolvedValue({ modifiedCount: 1 } as UpdateResult);

      expect((await run({ action: 'remove', ...input })).success).toEqual(true);
      expect(removeWatch).toHaveBeenCalledWith(1, '777', '2026-09-01', '2026-09-03');
    });

    it('should ask for the missing dates instead of removing by hotel alone', async () => {
      expect((await run({ action: 'remove', hotelId: '777' })).success).toEqual(false);
      expect(removeWatch).not.toHaveBeenCalled();
    });

    it('should report when nothing matched', async () => {
      vi.mocked(removeWatch).mockResolvedValue({ modifiedCount: 0 } as UpdateResult);

      expect((await run({ action: 'remove', url: STAY_URL })).error).toContain('No matching active watch');
    });
  });

  it('should list watches with everything needed to remove them later', async () => {
    vi.mocked(getActiveWatchesByChatId).mockResolvedValue([{ hotelId: '777', hotelName: null, ...STAY, currency: 'ILS', lastPrice: 900 } as HotelWatch]);

    expect((await run({ action: 'list' })).watches).toEqual([{ hotel: '777', hotelId: '777', checkin: '2026-09-01', checkout: '2026-09-03', lowestPrice: 'ILS 900' }]);
  });
});
