import type { Bot } from 'grammy';
import { getEventOutcomes, getMarketById } from '@services/polymarket';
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
        throw new Error('Market not found: 503');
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
});
