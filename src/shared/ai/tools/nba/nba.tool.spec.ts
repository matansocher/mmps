import { buildNbaBracket, getNbaGamesByDate, getNbaPlayoffs, getNbaStandings, getNbaTeamGames } from '@shared/nba';
import { PLAYOFFS_2026, STANDINGS_2026, toScoresGames } from '@shared/nba/playoffs-2026.fixture';
import { nbaTool } from './nba.tool';

vi.mock('@shared/nba', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/nba')>()),
  getNbaGamesByDate: vi.fn(),
  getNbaPlayoffs: vi.fn(),
  getNbaStandings: vi.fn(),
  getNbaTeamGames: vi.fn(),
}));

const PLAYOFFS = { bracket: buildNbaBracket(toScoresGames(PLAYOFFS_2026), STANDINGS_2026, 2026), playIn: [], hasStarted: true };

describe('nbaTool', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(getNbaPlayoffs).mockReset().mockResolvedValue(PLAYOFFS);
    vi.mocked(getNbaStandings).mockReset().mockResolvedValue(STANDINGS_2026);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return the conference place during the regular season', async () => {
    vi.setSystemTime('2026-12-30T10:00:00Z');

    const result = await nbaTool.invoke({ action: 'standings', team: 'LAL' });

    expect(result).toMatchObject({ standings: { West: STANDINGS_2026.West }, team: { code: 'LAL', position: 4 } });
    expect(result).not.toHaveProperty('standings.East');
    expect(getNbaPlayoffs).not.toHaveBeenCalled();
  });

  it('should return only the conference that was asked for', async () => {
    vi.setSystemTime('2026-12-30T10:00:00Z');

    expect(await nbaTool.invoke({ action: 'standings', conference: 'East' })).toEqual({ standings: { East: STANDINGS_2026.East } });
  });

  it('should return the bracket for standings once the playoffs started', async () => {
    vi.setSystemTime('2026-05-20T10:00:00Z');

    const result = await nbaTool.invoke({ action: 'standings', team: 'LAL' });

    expect(result).toMatchObject({ team: 'LAL', isTeamEliminated: true, teamSeries: { round: 'conferenceSemifinals', winner: 'OKC' } });
  });

  test.each([
    { name: 'the table was asked for', table: true, hasStarted: true },
    { name: 'the playoffs have not started', table: undefined, hasStarted: false },
  ])('should return the table in April when $name', async ({ table, hasStarted }) => {
    vi.setSystemTime('2026-04-14T10:00:00Z');
    vi.mocked(getNbaPlayoffs).mockResolvedValue({ ...PLAYOFFS, hasStarted });

    expect(await nbaTool.invoke({ action: 'standings', table })).toEqual({ standings: STANDINGS_2026 });
  });

  test.each([
    { now: '2026-05-20T10:00:00Z', year: undefined, expected: 2026 },
    { now: '2026-12-30T10:00:00Z', year: undefined, expected: 2027 },
    { now: '2026-12-30T10:00:00Z', year: 2026, expected: 2026 },
  ])('should load the $expected playoffs on $now when asked for year $year', async ({ now, year, expected }) => {
    vi.setSystemTime(now);
    await nbaTool.invoke({ action: 'playoffs', year });
    expect(getNbaPlayoffs).toHaveBeenCalledWith(expected);
  });

  it('should say so when the playoffs have no games yet', async () => {
    vi.mocked(getNbaPlayoffs).mockResolvedValue(null);
    expect(await nbaTool.invoke({ action: 'playoffs', year: 2027 })).toContain('no games yet');
  });

  it('should load the team games, or the games of a day', async () => {
    vi.setSystemTime('2026-12-30T10:00:00Z');
    vi.mocked(getNbaTeamGames).mockResolvedValue({ live: [], lastResults: [], upcoming: [] });
    vi.mocked(getNbaGamesByDate).mockResolvedValue([]);

    expect(await nbaTool.invoke({ action: 'games', team: 'LAL' })).toMatchObject({ team: 'Los Angeles Lakers' });
    await nbaTool.invoke({ action: 'games' });
    expect(getNbaGamesByDate).toHaveBeenLastCalledWith('2026-12-30', undefined);
    await nbaTool.invoke({ action: 'games', team: 'LAL', date: '2026-12-26' });
    expect(getNbaGamesByDate).toHaveBeenLastCalledWith('2026-12-26', 'LAL');
  });
});
