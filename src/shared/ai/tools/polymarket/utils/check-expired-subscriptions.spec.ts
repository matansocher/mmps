import { Logger } from '@core/utils';
import { getActiveSubscriptionsByChatId, removeSubscription } from '@shared/polymarket-follower';
import type { Subscription } from '@shared/polymarket-follower';
import { checkAndCleanExpiredSubscriptions } from './check-expired-subscriptions';

vi.mock('@shared/polymarket-follower', () => ({
  getActiveSubscriptionsByChatId: vi.fn(),
  removeSubscription: vi.fn(),
}));

const CHAT_ID = 123;

// Synthetic responses. Only fetch is stubbed, so these also cover how the service reads each response.
const OPEN_MARKET = { id: 'm1', slug: 'spain', question: 'Spain?', groupItemTitle: 'Spain', outcomePrices: '["0.3", "0.7"]', active: true, closed: false };
const OPEN_EVENT = { id: 'e1', slug: 'world-cup', title: 'World Cup', active: true, closed: false, negRisk: true, markets: [OPEN_MARKET] };

function createSubscription(type: Subscription['type']): Subscription {
  return {
    marketId: 'id-1',
    marketSlug: 'some-slug',
    marketQuestion: 'Who wins?',
    chatId: CHAT_ID,
    type,
    lastNotifiedPrice: null,
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  };
}

function json(body: unknown, status = 200) {
  return async () => new Response(JSON.stringify(body), { status });
}

const timeout = () => Promise.reject(new DOMException('timed out', 'TimeoutError'));
const networkFailure = () => Promise.reject(new TypeError('fetch failed'));

describe('checkAndCleanExpiredSubscriptions()', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.mocked(removeSubscription).mockReset();
    vi.stubGlobal('fetch', fetchMock.mockReset());
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test.each([
    { type: 'binary', name: 'open', respond: json(OPEN_MARKET) },
    { type: 'binary', name: '503', respond: json({}, 503) },
    { type: 'binary', name: '429', respond: json({}, 429) },
    { type: 'binary', name: 'timeout', respond: timeout },
    { type: 'binary', name: 'network failure', respond: networkFailure },
    { type: 'binary', name: 'malformed', respond: json({ error: 'oops' }) },
    { type: 'binary', name: 'empty body', respond: async () => new Response('') },
    { type: 'binary', name: 'null', respond: json(null) },
    { type: 'binary', name: 'empty list', respond: json([]) },
    { type: 'multi', name: 'open', respond: json(OPEN_EVENT) },
    { type: 'multi', name: '503', respond: json({}, 503) },
    { type: 'multi', name: '429', respond: json({}, 429) },
    { type: 'multi', name: 'timeout', respond: timeout },
    { type: 'multi', name: 'network failure', respond: networkFailure },
    { type: 'multi', name: 'malformed', respond: json({ error: 'oops' }) },
    { type: 'multi', name: 'empty body', respond: async () => new Response('') },
    { type: 'multi', name: 'null', respond: json(null) },
    { type: 'multi', name: 'empty list', respond: json([]) },
    { type: 'multi', name: 'open event without markets', respond: json({ ...OPEN_EVENT, markets: [] }) },
    { type: 'multi', name: 'open event with only placeholder markets', respond: json({ ...OPEN_EVENT, markets: [{ ...OPEN_MARKET, active: false }] }) },
  ] as const)('should keep a $type subscription when the response is: $name', async ({ type, respond }) => {
    vi.mocked(getActiveSubscriptionsByChatId).mockResolvedValue([createSubscription(type)]);
    fetchMock.mockImplementation(respond);

    expect(await checkAndCleanExpiredSubscriptions(CHAT_ID)).toEqual({ expiredSubscriptions: [], message: null });
    expect(removeSubscription).not.toHaveBeenCalled();
  });

  test.each([
    { type: 'binary', name: '404', respond: json({}, 404), finalPrice: 'Market unavailable' },
    { type: 'binary', name: 'closed', respond: json({ ...OPEN_MARKET, closed: true, outcomePrices: '["1", "0"]' }), finalPrice: '100.0% Yes' },
    { type: 'multi', name: '404', respond: json({}, 404), finalPrice: 'Event unavailable' },
    { type: 'multi', name: 'closed', respond: json({ ...OPEN_EVENT, closed: true }), finalPrice: 'Spain 30.0%' },
    { type: 'multi', name: 'every market closed', respond: json({ ...OPEN_EVENT, markets: [{ ...OPEN_MARKET, closed: true }] }), finalPrice: 'Event ended' },
  ] as const)('should remove a $type subscription when the response is: $name', async ({ type, respond, finalPrice }) => {
    vi.mocked(getActiveSubscriptionsByChatId).mockResolvedValue([createSubscription(type)]);
    fetchMock.mockImplementation(respond);

    const { expiredSubscriptions, message } = await checkAndCleanExpiredSubscriptions(CHAT_ID);

    expect(removeSubscription).toHaveBeenCalledExactlyOnceWith('id-1', CHAT_ID);
    expect(expiredSubscriptions).toEqual([{ question: 'Who wins?', slug: 'some-slug', finalPrice }]);
    expect(message).toContain('1 market has ended');
  });

  it('should still remove an ended market when another one cannot be checked', async () => {
    vi.mocked(getActiveSubscriptionsByChatId).mockResolvedValue([createSubscription('multi'), { ...createSubscription('binary'), marketId: 'id-2' }]);
    fetchMock.mockImplementationOnce(timeout).mockImplementationOnce(json({ ...OPEN_MARKET, closed: true }));

    await checkAndCleanExpiredSubscriptions(CHAT_ID);

    expect(removeSubscription).toHaveBeenCalledExactlyOnceWith('id-2', CHAT_ID);
  });
});
