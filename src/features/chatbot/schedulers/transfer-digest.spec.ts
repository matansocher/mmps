import type { Bot } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getPendingRumours, markPendingRumoursSent } from '@shared/transfer-tracker';
import type { PendingRumour } from '@shared/transfer-tracker';
import type { ChatbotService } from '../chatbot.service';
import { transferDigest } from './transfer-digest';

vi.mock('@shared/transfer-tracker', () => ({ getPendingRumours: vi.fn(), markPendingRumoursSent: vi.fn() }));

function createPending(overrides: Partial<PendingRumour> = {}): PendingRumour {
  return {
    chatId: 1,
    rumourId: 'player-to-lyon',
    reportedAt: new Date('2026-08-10T10:00:00.000Z'),
    summary: null,
    status: 'rumour',
    probability: 40,
    playerName: 'Player',
    playerPosition: null,
    marketValueEur: 30_000_000,
    feeLabel: null,
    fromClub: 'Arsenal',
    toClub: 'OL',
    sourceName: null,
    sourceUrl: null,
    collectedAt: new Date('2026-08-10T11:00:00.000Z'),
    sentCount: 0,
    ...overrides,
  };
}

describe('transferDigest()', () => {
  const sendRichMessage = vi.fn();
  const sendMessage = vi.fn();
  const bot = { api: { sendRichMessage, sendMessage } } as unknown as Bot;
  const recordProactiveMessage = vi.fn();
  const chatbotService = { recordProactiveMessage } as unknown as ChatbotService;

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('should do nothing when no rumours are pending', async () => {
    vi.mocked(getPendingRumours).mockResolvedValue([]);

    await transferDigest(bot, chatbotService);

    expect(sendRichMessage).not.toHaveBeenCalled();
    expect(markPendingRumoursSent).not.toHaveBeenCalled();
  });

  it('should show a move reported under two club spellings once, with the higher probability, and count both copies as sent', async () => {
    const pending = [createPending(), createPending({ rumourId: 'player-to-lione', toClub: 'Lione', probability: 70 })];
    vi.mocked(getPendingRumours).mockResolvedValue(pending);

    await transferDigest(bot, chatbotService);

    const { markdown } = sendRichMessage.mock.calls[0][1];
    expect(markdown).toContain('(1)');
    expect(markdown).toContain('70%');
    expect(markdown).not.toContain('40%');
    expect(markPendingRumoursSent).toHaveBeenCalledWith(pending);
    expect(recordProactiveMessage).toHaveBeenCalledWith(MY_USER_ID, markdown, 'transfer-digest', { untrusted: true });
  });

  test.each<{ case: string; other: Partial<PendingRumour> }>([
    { case: 'stage', other: { status: 'confirmed' } },
    { case: 'destination', other: { toClub: 'Chelsea' } },
    { case: 'player', other: { playerName: 'Another' } },
  ])('should keep rumours that differ in $case', async ({ other }) => {
    vi.mocked(getPendingRumours).mockResolvedValue([createPending(), createPending({ rumourId: 'other', ...other })]);

    await transferDigest(bot, chatbotService);

    expect(sendRichMessage.mock.calls[0][1].markdown).toContain('(2)');
  });

  it('should deliver the plain fallback and count the rumours as sent when the rich table is rejected', async () => {
    vi.mocked(getPendingRumours).mockResolvedValue([createPending()]);
    sendRichMessage.mockRejectedValue(new Error('rich messages unavailable'));

    await transferDigest(bot, chatbotService);

    expect(sendMessage.mock.calls[0][1]).toContain('Arsenal → Lyon');
    expect(markPendingRumoursSent).toHaveBeenCalledTimes(1);
  });

  it('should keep the rumours for the next digest when nothing could be delivered', async () => {
    vi.mocked(getPendingRumours).mockResolvedValue([createPending()]);
    sendRichMessage.mockRejectedValue(new Error('rich messages unavailable'));
    sendMessage.mockRejectedValue(new Error('telegram down'));

    await transferDigest(bot, chatbotService);

    expect(markPendingRumoursSent).not.toHaveBeenCalled();
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });
});
