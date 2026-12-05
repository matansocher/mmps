import type { Bot } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getResponse } from '@services/openai';
import { getMakavdiaResults, type MakavdiaCompetitor, type MakavdiaGameResult } from '@services/scores-365';
import { sendShortenedMessage } from '@services/telegram';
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
  const headers = [{ type: 1, category: 1, title: 'Points' }];

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T07:30:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  it('sends only the latest game on the Jerusalem date to one summary request', async () => {
    const early = gameResult(1, '2026-12-04T22:15:00Z');
    const latest = gameResult(2, '2026-12-04T23:15:00Z');
    const tomorrow = gameResult(3, '2026-12-05T22:15:00Z');
    vi.mocked(getMakavdiaResults).mockResolvedValue({ games: [tomorrow, early, latest], headers });
    vi.mocked(getResponse).mockResolvedValue({ id: 'response', result: { summary: 'Avdija scored 27 points.' } });

    await makavdiaUpdate(bot);

    expect(getMakavdiaResults).toHaveBeenCalledTimes(1);
    expect(getResponse).toHaveBeenCalledTimes(1);
    expect(getResponse).toHaveBeenCalledWith(expect.objectContaining({ input: JSON.stringify({ game: latest, headers }), store: false }));
    expect(sendShortenedMessage).toHaveBeenCalledExactlyOnceWith(bot, MY_USER_ID, '🏀 Makavdia - 2026-12-05\n\nAvdija scored 27 points.');
  });

  it('skips the model and Telegram when no game falls on the Jerusalem date', async () => {
    vi.mocked(getMakavdiaResults).mockResolvedValue({ games: [gameResult(1, '2026-12-04T21:59:00Z'), gameResult(2, '2026-12-05T22:00:00Z')], headers });

    await makavdiaUpdate(bot);

    expect(getResponse).not.toHaveBeenCalled();
    expect(sendShortenedMessage).not.toHaveBeenCalled();
  });
});
