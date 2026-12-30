import type { ScoresGame } from '@services/scores-365';
import { NBA_TEAMS } from './teams';
import type { NbaTeamCode } from './teams';
import type { NbaStandings, NbaStandingsRow } from './types';

// The real 2026 postseason, used by the specs and the image previews.
export type SeriesResult = readonly [stageName: string, winner: NbaTeamCode, loser: NbaTeamCode, winnerWins: number, loserWins: number];

export const FIRST_ROUND_2026: readonly SeriesResult[] = [
  ['1st Round', 'CLE', 'TOR', 4, 3],
  ['1st Round', 'MIN', 'DEN', 4, 2],
  ['1st Round', 'NYK', 'ATL', 4, 2],
  ['1st Round', 'LAL', 'HOU', 4, 2],
  ['1st Round', 'PHI', 'BOS', 4, 3],
  ['1st Round', 'OKC', 'PHX', 4, 0],
  ['1st Round', 'DET', 'ORL', 4, 3],
  ['1st Round', 'SAS', 'POR', 4, 1],
];

export const PLAYOFFS_2026: readonly SeriesResult[] = [
  ...FIRST_ROUND_2026,
  ['Conference Semi Finals', 'NYK', 'PHI', 4, 0],
  ['Conference Semi Finals', 'SAS', 'MIN', 4, 2],
  ['Conference Semi Finals', 'CLE', 'DET', 4, 3],
  ['Conference Semi Finals', 'OKC', 'LAL', 4, 0],
  ['Conference Finals', 'SAS', 'OKC', 4, 3],
  ['Conference Finals', 'NYK', 'CLE', 4, 0],
  ['Finals', 'NYK', 'SAS', 4, 1],
];

const toRows = (codes: readonly NbaTeamCode[]): NbaStandingsRow[] => codes.map((code, index) => ({ position: index + 1, code, team: NBA_TEAMS[code].name }));

// Phoenix is 7th here, but the play-in made Portland the 7th seed.
export const STANDINGS_2026: NbaStandings = {
  East: toRows(['DET', 'BOS', 'NYK', 'CLE', 'TOR', 'ATL', 'PHI', 'ORL', 'CHA', 'MIA']),
  West: toRows(['OKC', 'SAS', 'DEN', 'LAL', 'HOU', 'MIN', 'PHX', 'POR', 'LAC', 'GSW']),
};

export function toScoresGames(results: readonly SeriesResult[]): ScoresGame[] {
  return results.flatMap(([stageName, winner, loser, winnerWins, loserWins], seriesIndex) =>
    Array.from({ length: winnerWins + loserWins }, (_, index) => {
      const winnerScore = index < winnerWins ? 110 : 90;
      const winnerTeam = { id: NBA_TEAMS[winner].id, name: NBA_TEAMS[winner].name, score: winnerScore };
      const loserTeam = { id: NBA_TEAMS[loser].id, name: NBA_TEAMS[loser].name, score: 100 };
      const isWinnerHome = index % 2 === 0;
      return {
        id: seriesIndex * 10 + index,
        competitionId: 103,
        seasonNum: 86,
        stageName,
        startTime: '2026-05-01T03:00:00+03:00',
        statusGroup: 4,
        homeCompetitor: isWinnerHome ? winnerTeam : loserTeam,
        awayCompetitor: isWinnerHome ? loserTeam : winnerTeam,
      };
    }),
  );
}
