import type { Bot } from 'grammy';
import cron from 'node-cron';
import { notify } from '@services/notifier';
import type { CompetitionDetails } from '@services/scores-365';
import { BLOCKED_ERROR, sendShortenedMessage } from '@services/telegram';
import { getActiveSubscriptions, updateSubscription } from '@shared/coach';
import type { Subscription } from '@shared/coach';
import { CoachBotSchedulerService } from './coach-scheduler.service';
import type { CoachService } from './coach.service';

vi.mock('node-cron', () => ({ default: { schedule: vi.fn() } }));
vi.mock('@services/notifier', () => ({ notify: vi.fn() }));
vi.mock('@services/telegram', () => ({ BLOCKED_ERROR: 'bot was blocked by the user', TELEGRAM_MAX_MESSAGE_LENGTH: 4095, sendShortenedMessage: vi.fn() }));
vi.mock('@shared/coach', () => ({ getActiveSubscriptions: vi.fn(), getUserDetails: vi.fn(), updateSubscription: vi.fn() }));

describe('CoachBotSchedulerService', () => {
  const getMatchesSummary = vi.fn();
  const buildSummaryMessageFromDetails = vi.fn();
  const summary = [{ competition: { id: 1 } }] as unknown as CompetitionDetails[];

  async function runScheduledFlow(): Promise<void> {
    const coachService = { getMatchesSummary, buildSummaryMessageFromDetails } as unknown as CoachService;
    new CoachBotSchedulerService(coachService, {} as Bot).init();
    const handler = vi.mocked(cron.schedule).mock.calls[0][1] as () => Promise<void>;
    await handler();
  }

  function mockSubscriptions(...subscriptions: Partial<Subscription>[]): void {
    vi.mocked(getActiveSubscriptions).mockResolvedValue(subscriptions as Subscription[]);
  }

  function getMessagedChats(): number[] {
    return vi.mocked(sendShortenedMessage).mock.calls.map(([, chatId]) => chatId);
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    getMatchesSummary.mockResolvedValue(summary);
    buildSummaryMessageFromDetails.mockReturnValue('matches');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should fetch the matches once and build each message from the leagues the user follows', async () => {
    mockSubscriptions({ chatId: 1, customLeagues: [7] }, { chatId: 2 });

    await runScheduledFlow();

    expect(getMatchesSummary).toHaveBeenCalledTimes(1);
    expect(buildSummaryMessageFromDetails.mock.calls).toEqual([
      [summary, { chatId: 1, customLeagues: [7] }, false],
      [summary, { chatId: 2 }, false],
    ]);
    expect(getMessagedChats()).toEqual([1, 2]);
  });

  it('should hide results only for a user who asked for it', async () => {
    mockSubscriptions({ chatId: 1, hideResults: true }, { chatId: 2 });

    await runScheduledFlow();

    expect(buildSummaryMessageFromDetails.mock.calls.map(([, , hideResults]) => hideResults)).toEqual([true, false]);
    expect(vi.mocked(sendShortenedMessage).mock.calls.map(([, , , form]) => form)).toEqual([{ parse_mode: 'HTML' }, { parse_mode: 'Markdown' }]);
  });

  it('should cut a long message between matches', async () => {
    const line = '<tg-spoiler>2 - 1</tg-spoiler>';
    mockSubscriptions({ chatId: 1, hideResults: true });
    buildSummaryMessageFromDetails.mockReturnValue(Array(200).fill(line).join('\n'));

    await runScheduledFlow();

    const [, , text] = vi.mocked(sendShortenedMessage).mock.calls[0];
    expect(text.length).toBeLessThanOrEqual(4095);
    expect(text.endsWith(line)).toEqual(true);
  });

  it('should skip a user with no matches in their leagues', async () => {
    mockSubscriptions({ chatId: 1 }, { chatId: 2 });
    buildSummaryMessageFromDetails.mockReturnValueOnce('');

    await runScheduledFlow();

    expect(getMessagedChats()).toEqual([2]);
  });

  it('should deactivate a user who blocked the bot and still message the rest', async () => {
    mockSubscriptions({ chatId: 1 }, { chatId: 2 });
    vi.mocked(sendShortenedMessage).mockRejectedValueOnce(new Error(`Forbidden: ${BLOCKED_ERROR}`));

    await runScheduledFlow();

    expect(vi.mocked(updateSubscription).mock.calls).toEqual([[1, { isActive: false }]]);
    expect(getMessagedChats()).toEqual([1, 2]);
  });

  it('should keep a user active after any other delivery error and report it', async () => {
    mockSubscriptions({ chatId: 1 }, { chatId: 2 });
    vi.mocked(sendShortenedMessage).mockRejectedValueOnce(new Error('timeout'));

    await runScheduledFlow();

    expect(updateSubscription).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(getMessagedChats()).toEqual([1, 2]);
  });

  it('should report a failed matches fetch instead of throwing', async () => {
    mockSubscriptions({ chatId: 1 });
    getMatchesSummary.mockRejectedValue(new Error('scores down'));

    await runScheduledFlow();

    expect(notify).toHaveBeenCalledTimes(1);
    expect(getMessagedChats()).toEqual([]);
  });
});
