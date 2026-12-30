import { getCompetitorGames, getGamesByDate, getStandings } from '@services/scores-365';
import type { ScoresGame } from '@services/scores-365';
import { getNbaPlayoffs, getNbaStandings, getNbaTeamGames } from './nba';
import { NBA_TEAMS } from './teams';

vi.mock('@services/scores-365', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@services/scores-365')>()),
  getCompetitorGames: vi.fn(),
  getGamesByDate: vi.fn(),
  getStandings: vi.fn(),
}));

const game = (id: number, statusGroup: number, startTime: string, extra: Partial<ScoresGame> = {}): ScoresGame => ({
  id,
  competitionId: 103,
  seasonNum: 86,
  startTime,
  statusGroup,
  homeCompetitor: { id: NBA_TEAMS.LAL.id, name: 'Los Angeles Lakers', score: statusGroup === 2 ? -1 : 131 },
  awayCompetitor: { id: NBA_TEAMS.HOU.id, name: 'Houston Rockets', score: statusGroup === 2 ? -1 : 113 },
  ...extra,
});

describe('getNbaTeamGames()', () => {
  it('should split live, finished and scheduled games, without duplicates or other competitions', async () => {
    const live = game(3, 3, '2026-12-30T05:30:00+02:00');
    vi.mocked(getCompetitorGames).mockImplementation(async (_, kind) =>
      kind === 'results'
        ? [game(1, 4, '2026-12-26T00:00:00+02:00'), game(2, 4, '2026-12-28T04:00:00+02:00'), live, game(9, 4, '2026-12-29T04:00:00+02:00', { competitionId: 1 })]
        : [game(5, 2, '2027-01-03T03:00:00+02:00'), game(4, 2, '2027-01-01T03:00:00+02:00')],
    );
    vi.mocked(getGamesByDate).mockResolvedValue([live]);

    const games = await getNbaTeamGames('LAL');

    expect(games.live.map(({ id }) => id)).toEqual([3]);
    expect(games.lastResults.map(({ id }) => id)).toEqual([2, 1]);
    expect(games.upcoming.map(({ id }) => id)).toEqual([4, 5]);
    expect(games.lastResults[0]).toMatchObject({ date: '2026-12-28', time: '04:00', homeScore: 131, awayScore: 113, status: 'final' });
    expect(games.upcoming[0]).toMatchObject({ homeScore: null, awayScore: null, status: 'scheduled' });
  });
});

describe('getNbaStandings()', () => {
  it('should split the table by conference and name the zone', async () => {
    vi.mocked(getStandings).mockResolvedValue({
      competitionId: 103,
      destinations: [{ num: 1, name: 'Playoffs', color: '#F5CB25' }],
      rows: [
        { competitor: { id: NBA_TEAMS.LAL.id, name: 'Los Angeles Lakers' }, position: 2, points: 58, gamesWon: 25, gamesLost: 8, gamesBehind: '3', formattedStrike: 'W2', destinationNum: 1 },
        { competitor: { id: NBA_TEAMS.SAS.id, name: 'San Antonio Spurs' }, position: 1, points: 60 },
        { competitor: { id: NBA_TEAMS.BOS.id, name: 'Boston Celtics' }, position: 1, points: 56 },
      ],
    });

    const standings = await getNbaStandings();

    expect(standings?.West.map(({ code }) => code)).toEqual(['SAS', 'LAL']);
    expect(standings?.East.map(({ code }) => code)).toEqual(['BOS']);
    expect(standings?.West[1]).toMatchObject({ position: 2, wins: 25, losses: 8, gamesBehind: '3', streak: 'W2', zone: 'Playoffs', zoneColor: '#F5CB25' });
  });
});

describe('getNbaPlayoffs()', () => {
  beforeEach(() => {
    vi.mocked(getStandings).mockResolvedValue({ competitionId: 103, rows: [] });
  });

  it('should return null when only regular season or mislabelled games exist', async () => {
    vi.mocked(getGamesByDate).mockResolvedValue([game(1, 4, '2026-04-12T03:00:00+03:00'), game(2, 4, '2026-04-12T03:00:00+03:00', { stageName: 'Conference Semi Finals', seasonNum: 3 })]);

    expect(await getNbaPlayoffs(2026)).toEqual(null);
  });

  test.each([
    { statusGroup: 2, hasStarted: false },
    { statusGroup: 3, hasStarted: true },
    { statusGroup: 4, hasStarted: true },
  ])('should return hasStarted $hasStarted for status group $statusGroup', async ({ statusGroup, hasStarted }) => {
    vi.mocked(getGamesByDate).mockResolvedValue([game(1, statusGroup, '2026-04-15T03:00:00+03:00', { stageName: 'Play-In' })]);

    const playoffs = await getNbaPlayoffs(2026);

    expect(playoffs?.hasStarted).toEqual(hasStarted);
    expect(getStandings).toHaveBeenLastCalledWith(103, undefined, 86);
  });
});
