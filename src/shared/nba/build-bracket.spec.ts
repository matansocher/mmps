import type { ScoresGame } from '@services/scores-365';
import { buildNbaBracket, findLatestSeries } from './build-bracket';
import { FIRST_ROUND_2026, PLAYOFFS_2026, STANDINGS_2026, toScoresGames } from './playoffs-2026.fixture';
import type { SeriesResult } from './playoffs-2026.fixture';
import type { NbaSeries } from './types';

const build = (results: readonly SeriesResult[]) => buildNbaBracket(toScoresGames(results), STANDINGS_2026, 2026);

const describeSeries = ({ top, bottom }: NbaSeries) => [top, bottom].map((team) => (team ? `${team.seed} ${team.code} ${team.wins}` : 'TBD')).join(' - ');

describe('buildNbaBracket()', () => {
  it('should rebuild the whole 2026 playoffs', () => {
    const { season, west, east, finals, champion } = build(PLAYOFFS_2026);

    expect(season).toEqual('2025-26');
    expect(west.firstRound.map(describeSeries)).toEqual(['1 OKC 4 - 8 PHX 0', '4 LAL 4 - 5 HOU 2', '3 DEN 2 - 6 MIN 4', '2 SAS 4 - 7 POR 1']);
    expect(west.semifinals.map(describeSeries)).toEqual(['1 OKC 4 - 4 LAL 0', '6 MIN 2 - 2 SAS 4']);
    expect(describeSeries(west.final)).toEqual('1 OKC 3 - 2 SAS 4');
    expect(east.firstRound.map(describeSeries)).toEqual(['1 DET 4 - 8 ORL 3', '4 CLE 4 - 5 TOR 3', '3 NYK 4 - 6 ATL 2', '2 BOS 3 - 7 PHI 4']);
    expect(east.semifinals.map(describeSeries)).toEqual(['1 DET 3 - 4 CLE 4', '3 NYK 4 - 7 PHI 0']);
    expect(describeSeries(east.final)).toEqual('4 CLE 0 - 3 NYK 4');
    expect(describeSeries(finals)).toEqual('2 SAS 1 - 3 NYK 4');
    expect(champion).toEqual('NYK');
  });

  it('should leave seeds 7 and 8 undecided until their first round games are published', () => {
    const { west, finals, champion } = build([['Play-In', 'POR', 'PHX', 1, 0]]);

    expect(west.firstRound.map(describeSeries)).toEqual(['1 OKC 0 - TBD', '4 LAL 0 - 5 HOU 0', '3 DEN 0 - 6 MIN 0', '2 SAS 0 - TBD']);
    expect(west.semifinals.map(describeSeries)).toEqual(['TBD - TBD', 'TBD - TBD']);
    expect(describeSeries(finals)).toEqual('TBD - TBD');
    expect(champion).toEqual(null);
  });

  it('should advance only the teams that already won their series', () => {
    const { west } = build([
      ['1st Round', 'OKC', 'PHX', 4, 0],
      ['1st Round', 'LAL', 'HOU', 3, 2],
    ]);

    expect(west.firstRound[1].winner).toEqual(null);
    expect(west.semifinals.map(describeSeries)).toEqual(['1 OKC 0 - TBD', 'TBD - TBD']);
  });

  it('should not count live, scheduled or called off games as wins', () => {
    const [game] = toScoresGames([['1st Round', 'LAL', 'HOU', 1, 0]]);
    const calledOff: ScoresGame = { ...game, homeCompetitor: { ...game.homeCompetitor, score: -1 }, awayCompetitor: { ...game.awayCompetitor, score: -1 } };
    const games = [{ ...game, statusGroup: 3 }, { ...game, statusGroup: 2 }, calledOff];

    expect(describeSeries(buildNbaBracket(games, STANDINGS_2026, 2026).west.firstRound[1])).toEqual('4 LAL 0 - 5 HOU 0');
  });
});

describe('findLatestSeries()', () => {
  test.each([
    { name: 'the furthest round reached', results: PLAYOFFS_2026, code: 'LAL', expected: '1 OKC 4 - 4 LAL 0' },
    { name: 'the next series before it starts', results: FIRST_ROUND_2026, code: 'LAL', expected: '1 OKC 0 - 4 LAL 0' },
    { name: 'the finals', results: PLAYOFFS_2026, code: 'SAS', expected: '2 SAS 1 - 3 NYK 4' },
  ] as const)('should return $name', ({ results, code, expected }) => {
    const series = findLatestSeries(build(results), code);
    expect(series && describeSeries(series)).toEqual(expected);
  });

  it('should return null for a team outside the bracket', () => {
    expect(findLatestSeries(build(PLAYOFFS_2026), 'UTA')).toEqual(null);
  });
});
