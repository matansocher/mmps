import { getMongoCollection } from '@core/mongo';
import { getSubscriptionsGroupedByChatId as getPolymarketSubscriptions } from '@shared/polymarket-follower';
import { getSubscriptionsGroupedByChatId as getSpotifySubscriptions } from './subscription.repository';

vi.mock('@core/mongo', () => ({ getMongoCollection: vi.fn() }));

describe.each([
  { name: 'spotify', getGrouped: getSpotifySubscriptions },
  { name: 'polymarket', getGrouped: getPolymarketSubscriptions },
])('$name getSubscriptionsGroupedByChatId()', ({ getGrouped }) => {
  function mockSubscriptions(subscriptions: { readonly chatId: number; readonly id: string }[]) {
    const find = vi.fn(() => ({ toArray: async () => subscriptions }));
    vi.mocked(getMongoCollection).mockReturnValue({ find } as never);
    return find;
  }

  it('should keep every active subscription under its own chat', async () => {
    const [first, second, third] = [
      { chatId: 1, id: 'a' },
      { chatId: 2, id: 'a' },
      { chatId: 1, id: 'b' },
    ];
    const find = mockSubscriptions([first, second, third]);

    expect([...(await getGrouped())]).toEqual([
      [1, [first, third]],
      [2, [second]],
    ]);
    expect(find).toHaveBeenCalledWith({ isActive: true });
  });

  it('should return an empty map when nobody is subscribed', async () => {
    mockSubscriptions([]);

    expect((await getGrouped()).size).toEqual(0);
  });
});
