import type { Bot } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getResponse } from '@services/openai';
import { getMakavdiaResults, type MakavdiaCompetitor, type MakavdiaGameResult } from '@services/scores-365';
import { sendShortenedMessage } from '@services/telegram';
import type { ChatbotService } from '../chatbot.service';
import { makavdiaUpdate } from './makavdia-update';

vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));
vi.mock('@services/scores-365', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@services/scores-365')>()),
  getMakavdiaResults: vi.fn(),
}));
vi.mock('@services/telegram', () => ({ sendShortenedMessage: vi.fn() }));

function team(id: number, name: string, score: number, isWinner: boolean): MakavdiaCompetitor {
  return {
    id,
    name,
    score,
    isWinner,
    countryId: 1,
    sportId: 2,
    shortName: name,
    nameForURL: name,
    type: 1,
    popularityRank: 1,
    imageVersion: 1,
    color: '',
    awayColor: '',
    hasSquad: true,
    hasTransfers: false,
    competitorNum: id,
    hideOnSearch: false,
    hideOnCatalog: false,
  };
}

function gameResult(id: number, startTime: string): MakavdiaGameResult {
  return {
    game: {
      id,
      startTime,
      sportId: 2,
      competitionId: 1,
      seasonNum: 2026,
      stageNum: 1,
      groupNum: 1,
      competitionDisplayName: 'NBA',
      statusGroup: 4,
      statusText: 'Final',
      shortStatusText: 'Final',
      gameTimeAndStatusDisplayType: 1,
      homeCompetitor: team(1, 'Portland', 112, true),
      awayCompetitor: team(2, 'Boston', 105, false),
      winner: 1,
      scores: [112, 105],
      homeAwayTeamOrder: 1,
      hasPointByPoint: false,
      hasVideo: false,
    },
    played: true,
    hasStats: true,
    athleteStats: [{ type: 1, value: '27' }],
    relatedCompetitor: 1,
  };
}

describe('makavdiaUpdate()', () => {
  const bot = {} as Bot;
  const recordProactiveMessage = vi.fn<ChatbotService['recordProactiveMessage']>();
  const headers = [{ type: 1, category: 1, title: 'Points' }];

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T07:30:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  it('sends only the latest game of the last 24 hours to one summary request', async () => {
    const early = gameResult(1, '2026-12-04T22:15:00Z');
    const latest = gameResult(2, '2026-12-04T23:15:00Z');
    const tomorrow = gameResult(3, '2026-12-05T22:15:00Z');
    vi.mocked(getMakavdiaResults).mockResolvedValue({ games: [tomorrow, early, latest], headers });
    vi.mocked(getResponse).mockResolvedValue({ id: 'response', result: { summary: 'Avdija scored 27 points.' } });

    await makavdiaUpdate(bot, { recordProactiveMessage });

    expect(getMakavdiaResults).toHaveBeenCalledTimes(1);
    expect(getResponse).toHaveBeenCalledTimes(1);
    expect(getResponse).toHaveBeenCalledWith(expect.objectContaining({ input: JSON.stringify({ game: latest, headers }), store: false }));
    const message = '🏀 Makavdia - 2026-12-05\n\nAvdija scored 27 points.';
    expect(sendShortenedMessage).toHaveBeenCalledExactlyOnceWith(bot, MY_USER_ID, message);
    expect(recordProactiveMessage).toHaveBeenCalledExactlyOnceWith(MY_USER_ID, message, 'makavdia-update');
    expect(sendShortenedMessage).toHaveBeenCalledBefore(recordProactiveMessage);
  });

  it('sends a game that started before midnight in Jerusalem, dated by its own day', async () => {
    vi.mocked(getMakavdiaResults).mockResolvedValue({ games: [gameResult(1, '2026-12-04T18:00:00Z')], headers });
    vi.mocked(getResponse).mockResolvedValue({ id: 'response', result: { summary: 'Avdija scored 27 points.' } });

    await makavdiaUpdate(bot, { recordProactiveMessage });

    expect(sendShortenedMessage).toHaveBeenCalledExactlyOnceWith(bot, MY_USER_ID, '🏀 Makavdia - 2026-12-04\n\nAvdija scored 27 points.');
  });

  it('skips the model and Telegram when no game started in the last 24 hours', async () => {
    vi.mocked(getMakavdiaResults).mockResolvedValue({ games: [gameResult(1, '2026-12-04T07:30:00Z'), gameResult(2, '2026-12-05T07:31:00Z')], headers });

    await makavdiaUpdate(bot, { recordProactiveMessage });

    expect(getResponse).not.toHaveBeenCalled();
    expect(sendShortenedMessage).not.toHaveBeenCalled();
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });

  it('does not record an alert when delivery fails', async () => {
    vi.mocked(getMakavdiaResults).mockResolvedValue({ games: [gameResult(1, '2026-12-05T05:30:00Z')], headers });
    vi.mocked(getResponse).mockResolvedValue({ id: 'response', result: { summary: 'Avdija scored 27 points.' } });
    vi.mocked(sendShortenedMessage).mockRejectedValue(new Error('Telegram unavailable'));

    await makavdiaUpdate(bot, { recordProactiveMessage });

    expect(sendShortenedMessage).toHaveBeenCalledTimes(1);
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });
});
