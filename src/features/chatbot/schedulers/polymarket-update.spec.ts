import type { Bot } from 'grammy';
import { generateOddsImage, getEventOutcomes, getMarketById, PolymarketNotFoundError } from '@services/polymarket';
import type { MarketSummary, MultiOutcomeEventSummary } from '@services/polymarket';
import { getSubscriptionsGroupedByChatId, removeSubscription, updateSubscription } from '@shared/polymarket-follower';
import type { Subscription } from '@shared/polymarket-follower';
import type { ChatbotService } from '../chatbot.service';
import { polymarketUpdate } from './polymarket-update';

vi.mock('@services/polymarket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@services/polymarket')>()),
  generateOddsImage: vi.fn(() => null),
  getEventOutcomes: vi.fn(),
  getMarketById: vi.fn(),
}));
vi.mock('@shared/polymarket-follower', () => ({
  getSubscriptionsGroupedByChatId: vi.fn(),
  removeSubscription: vi.fn(),
  updateSubscription: vi.fn(),
}));

const CHAT_ID = 123;

function createSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    marketId: 'market-1',
    marketSlug: 'market-one',
    marketQuestion: 'Old question?',
    chatId: CHAT_ID,
    type: 'binary',
    lastNotifiedPrice: 0.4,
    lastNotifiedOutcomes: null,
    isActive: true,
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
    updatedAt: new Date('2026-08-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createMarket(overrides: Partial<MarketSummary> = {}): MarketSummary {
  return {
    id: 'market-1',
    slug: 'market-one',
    question: 'Will it happen?',
    yesPrice: 0.65,
    noPrice: 0.35,
    volume24hr: 1000,
    oneDayPriceChange: null,
    endDate: '2026-12-31T00:00:00.000Z',
    active: true,
    closed: false,
    polymarketUrl: 'https://polymarket.com/event/market-one',
    ...overrides,
  };
}

function createEvent(overrides: Partial<MultiOutcomeEventSummary> = {}): MultiOutcomeEventSummary {
  return {
    id: 'event-1',
    title: 'World Cup Winner',
    slug: 'world-cup-winner',
    volume24hr: 1000,
    active: true,
    closed: false,
    negRisk: true,
    outcomes: ['Spain', 'France', 'Brazil', 'England', 'Japan'].map((outcome, index) => ({ outcome, probability: 0.3 - index * 0.05, oneDayPriceChange: null, marketSlug: outcome })),
    polymarketUrl: 'https://polymarket.com/event/world-cup-winner',
    ...overrides,
  };
}

describe('polymarketUpdate()', () => {
  const sendMessage = vi.fn();
  const bot = { api: { sendMessage } } as unknown as Bot;
  const recordProactiveMessage = vi.fn();
  const chatbotService = { recordProactiveMessage } as unknown as ChatbotService;

  function mockSubscriptions(...subscriptions: Subscription[]): void {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(new Map([[CHAT_ID, subscriptions]]));
  }

  beforeEach(() => {
    vi.resetAllMocks();
    sendMessage.mockResolvedValue({ message_id: 1 });
  });

  it('should report the change since the last notified price and store the new price as the baseline', async () => {
    mockSubscriptions(createSubscription());
    vi.mocked(getMarketById).mockResolvedValue(createMarket());

    await polymarketUpdate(bot, chatbotService);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][1]).toContain('Yes: 65.0% 📈 (+25.0%)');
    expect(updateSubscription).toHaveBeenCalledWith('market-1', CHAT_ID, { lastNotifiedPrice: 0.65, marketQuestion: 'Will it happen?' });
    expect(removeSubscription).not.toHaveBeenCalled();
  });

  it('should remove a closed market and announce its final price instead of a regular update', async () => {
    mockSubscriptions(createSubscription());
    vi.mocked(getMarketById).mockResolvedValue(createMarket({ closed: true, yesPrice: 1 }));

    await polymarketUpdate(bot, chatbotService);

    expect(removeSubscription).toHaveBeenCalledWith('market-1', CHAT_ID);
    expect(updateSubscription).not.toHaveBeenCalled();
    const message = sendMessage.mock.calls[0][1];
    expect(message).toContain('Closed Markets Removed');
    expect(message).toContain('Will it happen? (Final: 100.0% Yes)');
    expect(message).not.toContain('Daily Update');
  });

  it('should store only the displayed outcomes of a multi-outcome event as the next baseline', async () => {
    mockSubscriptions(createSubscription({ marketId: 'event-1', marketSlug: 'world-cup-winner', type: 'multi', lastNotifiedOutcomes: [{ outcome: 'Spain', probability: 0.2 }] }));
    vi.mocked(getEventOutcomes).mockResolvedValue(createEvent());

    await polymarketUpdate(bot, chatbotService);

    expect(getMarketById).not.toHaveBeenCalled();
    expect(sendMessage.mock.calls[0][1]).toContain('1. Spain: 30.0% 📈 (+10.0%)');
    const [marketId, chatId, update] = vi.mocked(updateSubscription).mock.calls[0];
    expect([marketId, chatId]).toEqual(['event-1', CHAT_ID]);
    expect(update.lastNotifiedOutcomes?.map(({ outcome }) => outcome)).toEqual(['Spain', 'France', 'Brazil', 'England']);
  });

  test.each([
    { case: 'closed', event: createEvent({ closed: true }), finalPrice: 'Spain 30.0%' },
    { case: 'left without open outcomes', event: createEvent({ outcomes: [] }), finalPrice: 'Event ended' },
  ])('should remove a multi-outcome event that is $case', async ({ event, finalPrice }) => {
    mockSubscriptions(createSubscription({ marketId: 'event-1', marketSlug: 'world-cup-winner', type: 'multi' }));
    vi.mocked(getEventOutcomes).mockResolvedValue(event);

    await polymarketUpdate(bot, chatbotService);

    expect(removeSubscription).toHaveBeenCalledWith('event-1', CHAT_ID);
    expect(sendMessage.mock.calls[0][1]).toContain(`World Cup Winner (Final: ${finalPrice})`);
  });

  it('should keep a subscription whose fetch fails and still report the others', async () => {
    mockSubscriptions(createSubscription({ marketId: 'broken' }), createSubscription());
    vi.mocked(getMarketById).mockImplementation(async (id) => {
      if (id === 'broken') {
        throw new Error('Market lookup failed: 503');
      }
      return createMarket();
    });

    await polymarketUpdate(bot, chatbotService);

    expect(removeSubscription).not.toHaveBeenCalled();
    expect(vi.mocked(updateSubscription).mock.calls.map(([marketId]) => marketId)).toEqual(['market-1']);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it('should stay silent when every fetch fails', async () => {
    mockSubscriptions(createSubscription());
    vi.mocked(getMarketById).mockRejectedValue(new Error('network down'));

    await polymarketUpdate(bot, chatbotService);

    expect(sendMessage).not.toHaveBeenCalled();
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });

  it('should resend without Markdown characters when Telegram rejects the formatted message', async () => {
    mockSubscriptions(createSubscription());
    vi.mocked(getMarketById).mockResolvedValue(createMarket({ question: 'Will *this* [break]?' }));
    sendMessage.mockRejectedValueOnce(new Error("can't parse entities"));

    await polymarketUpdate(bot, chatbotService);

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[1][1]).toContain('Will this break?');
    expect(sendMessage.mock.calls[1][2]).toEqual({});
  });

  it('should contain a chat that cannot be reached, without an unhandled rejection, and still update the next one', async () => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(
      new Map([
        [1, [createSubscription({ chatId: 1 })]],
        [2, [createSubscription({ chatId: 2 })]],
      ]),
    );
    vi.mocked(getMarketById).mockResolvedValue(createMarket());
    sendMessage.mockImplementation(async (chatId: number) => {
      if (chatId === 1) {
        throw new Error('telegram down');
      }
      return { message_id: 1 };
    });
    const onUnhandled = vi.fn();
    process.on('unhandledRejection', onUnhandled);
    try {
      await polymarketUpdate(bot, chatbotService);
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }

    expect(onUnhandled).not.toHaveBeenCalled();
    expect(sendMessage.mock.calls.map(([chatId]) => chatId)).toEqual([1, 1, 2]);
    expect(recordProactiveMessage.mock.calls.map(([chatId]) => chatId)).toEqual([2]);
  });

  describe('saving what was announced', () => {
    function mockMarkets(markets: Record<string, MarketSummary | Error>): void {
      mockSubscriptions(...Object.keys(markets).map((marketId) => createSubscription({ marketId, marketSlug: marketId })));
      vi.mocked(getMarketById).mockImplementation(async (id) => {
        const market = markets[id];
        if (market instanceof Error) {
          throw market;
        }
        return market;
      });
    }

    it('should keep the old price and the closed market when the message is not delivered', async () => {
      mockMarkets({ open: createMarket(), closed: createMarket({ closed: true }) });
      sendMessage.mockRejectedValue(new Error('telegram down'));

      await polymarketUpdate(bot, chatbotService);

      expect(updateSubscription).not.toHaveBeenCalled();
      expect(removeSubscription).not.toHaveBeenCalled();
    });

    it('should save only after the message was delivered', async () => {
      mockMarkets({ open: createMarket(), closed: createMarket({ closed: true }) });
      const order: string[] = [];
      sendMessage.mockImplementation(async () => order.push('send'));
      vi.mocked(updateSubscription).mockImplementation(async () => order.push('update') as never);
      vi.mocked(removeSubscription).mockImplementation(async () => order.push('remove') as never);

      await polymarketUpdate(bot, chatbotService);

      expect(order).toEqual(['send', 'update', 'remove']);
    });

    it('should split a digest over the Telegram limit without losing an item, and save only the delivered part', async () => {
      const ids = Array.from({ length: 30 }, (_, index) => `market-${String(index).padStart(2, '0')}`);
      mockMarkets(Object.fromEntries(ids.map((id) => [id, createMarket({ question: `${id} ${'x'.repeat(200)}`, slug: id, closed: id === 'market-29' })])));
      await polymarketUpdate(bot, chatbotService);

      const texts: string[] = sendMessage.mock.calls.map(([, text]) => text);
      expect(texts.length).toBeGreaterThan(1);
      expect(Math.max(...texts.map((text) => text.length))).toBeLessThanOrEqual(4096);
      expect(ids.filter((id) => !texts.some((text) => text.includes(`${id} xxx`)))).toEqual([]);

      vi.mocked(updateSubscription).mockClear();
      vi.mocked(removeSubscription).mockClear();
      sendMessage.mockReset();
      sendMessage.mockResolvedValueOnce({ message_id: 1 }).mockRejectedValue(new Error('telegram down'));
      await polymarketUpdate(bot, chatbotService);

      const saved = vi.mocked(updateSubscription).mock.calls.map(([marketId]) => marketId);
      expect(saved).toEqual(ids.filter((id) => texts[0].includes(`${id} xxx`)));
      expect(removeSubscription).not.toHaveBeenCalled();
    });

    it('should still save the other items when saving one fails', async () => {
      mockMarkets({ first: createMarket(), second: createMarket() });
      vi.mocked(updateSubscription).mockRejectedValueOnce(new Error('mongo down'));

      await polymarketUpdate(bot, chatbotService);

      expect(vi.mocked(updateSubscription).mock.calls.map(([marketId]) => marketId)).toEqual(['first', 'second']);
    });

    it('should send the odds image once, however many messages follow', async () => {
      const sendPhoto = vi.fn();
      vi.mocked(generateOddsImage).mockReturnValue(Buffer.from('image'));
      mockMarkets(Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`market-${index}`, createMarket({ question: 'x'.repeat(200) })])));

      await polymarketUpdate({ api: { sendMessage, sendPhoto } } as unknown as Bot, chatbotService);

      expect(sendMessage.mock.calls.length).toBeGreaterThan(1);
      expect(sendPhoto).toHaveBeenCalledTimes(1);
    });
  });

  test.each([
    { type: 'binary' as const, finalPrice: 'Market unavailable' },
    { type: 'multi' as const, finalPrice: 'Event unavailable' },
  ])('should announce a $type subscription that no longer exists as ended, then remove it', async ({ type, finalPrice }) => {
    mockSubscriptions(createSubscription({ type }));
    vi.mocked(getMarketById).mockRejectedValue(new PolymarketNotFoundError('Market not found: 404'));
    vi.mocked(getEventOutcomes).mockRejectedValue(new PolymarketNotFoundError('Event not found: 404'));

    await polymarketUpdate(bot, chatbotService);

    expect(sendMessage.mock.calls[0][1]).toContain(`Old question? (Final: ${finalPrice})`);
    expect(vi.mocked(removeSubscription).mock.calls).toEqual([['market-1', CHAT_ID]]);
  });

  it('should try a user who blocked the bot once, keep their subscriptions, and go on to the next chat', async () => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(
      new Map([
        [1, [createSubscription({ chatId: 1 })]],
        [2, [createSubscription({ chatId: 2 })]],
      ]),
    );
    vi.mocked(getMarketById).mockResolvedValue(createMarket({ closed: true }));
    sendMessage.mockRejectedValueOnce(new Error('403: Forbidden: bot was blocked by the user'));

    await polymarketUpdate(bot, chatbotService);

    expect(sendMessage.mock.calls.map(([chatId]) => chatId)).toEqual([1, 2]);
    expect(vi.mocked(removeSubscription).mock.calls).toEqual([['market-1', 2]]);
  });
});
