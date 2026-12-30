import type { ScoresGame } from '@services/scores-365';
import { getNbaTeamCode, NBA_TEAMS } from './teams';
import type { NbaConference, NbaTeamCode } from './teams';
import type { NbaBracket, NbaBracketTeam, NbaConferenceBracket, NbaRound, NbaSeries, NbaStandings } from './types';

const WINS_TO_ADVANCE = 4;
const FINISHED_STATUS_GROUP = 4;

// Top to bottom order of the first round, so that neighbouring winners meet next.
const FIRST_ROUND_SEEDS = [
  [1, 8],
  [4, 5],
  [3, 6],
  [2, 7],
] as const;

const STAGE_NAMES: Record<NbaRound, string> = {
  firstRound: '1st Round',
  conferenceSemifinals: 'Conference Semi Finals',
  conferenceFinals: 'Conference Finals',
  finals: 'Finals',
};

type Seeded = Pick<NbaBracketTeam, 'code' | 'seed'>;
type SeriesWins = ReadonlyMap<NbaTeamCode, number>;

// Every matchup of the round that has games, with the wins of both teams.
function collectSeries(games: readonly ScoresGame[], round: NbaRound): SeriesWins[] {
  const series = new Map<string, Map<NbaTeamCode, number>>();
  for (const { stageName, statusGroup, homeCompetitor, awayCompetitor } of games) {
    const home = getNbaTeamCode(homeCompetitor.id);
    const away = getNbaTeamCode(awayCompetitor.id);
    if (stageName !== STAGE_NAMES[round] || !home || !away) continue;
    const key = [home, away].sort().join('-');
    const wins =
      series.get(key) ??
      new Map([
        [home, 0],
        [away, 0],
      ]);
    series.set(key, wins);
    const homeScore = homeCompetitor.score ?? 0;
    const awayScore = awayCompetitor.score ?? 0;
    // Games that were called off have no score, so they count for nobody.
    if (statusGroup !== FINISHED_STATUS_GROUP || homeScore === awayScore) continue;
    const winner = homeScore > awayScore ? home : away;
    wins.set(winner, (wins.get(winner) ?? 0) + 1);
  }
  return [...series.values()];
}

function toSeries(round: NbaRound, allSeries: readonly SeriesWins[], top: Seeded | null, bottom: Seeded | null): NbaSeries {
  const wins = top && bottom ? allSeries.find((series) => series.has(top.code) && series.has(bottom.code)) : undefined;
  const toTeam = (team: Seeded | null): NbaBracketTeam | null => team && { code: team.code, name: NBA_TEAMS[team.code].name, seed: team.seed, wins: wins?.get(team.code) ?? 0 };
  const teams = { top: toTeam(top), bottom: toTeam(bottom) };
  const winner = [teams.top, teams.bottom].find((team) => team && team.wins >= WINS_TO_ADVANCE);
  return { round, ...teams, winner: winner?.code ?? null };
}

function getWinner({ top, bottom, winner }: NbaSeries): Seeded | null {
  return [top, bottom].find((team) => team && team.code === winner) ?? null;
}

function buildConference(games: readonly ScoresGame[], conference: NbaConference, standings: NbaStandings): NbaConferenceBracket {
  const firstRoundSeries = collectSeries(games, 'firstRound');
  const semifinalSeries = collectSeries(games, 'conferenceSemifinals');
  const firstRound = FIRST_ROUND_SEEDS.map(([topSeed, bottomSeed]) => {
    const top = standings[conference].find(({ position }) => position === topSeed);
    if (!top) return toSeries('firstRound', firstRoundSeries, null, null);
    // The play-in decides seeds 7 and 8, which the standings don't reflect, so the opponent comes from the matchup itself.
    const opponent = [...(firstRoundSeries.find((series) => series.has(top.code))?.keys() ?? [])].find((code) => code !== top.code);
    const fromStandings = bottomSeed <= 6 ? standings[conference].find(({ position }) => position === bottomSeed)?.code : undefined;
    const bottom = opponent ?? fromStandings;
    return toSeries('firstRound', firstRoundSeries, { code: top.code, seed: topSeed }, bottom ? { code: bottom, seed: bottomSeed } : null);
  });
  const semifinals = [0, 2].map((index) => toSeries('conferenceSemifinals', semifinalSeries, getWinner(firstRound[index]), getWinner(firstRound[index + 1])));
  const final = toSeries('conferenceFinals', collectSeries(games, 'conferenceFinals'), getWinner(semifinals[0]), getWinner(semifinals[1]));
  return { firstRound, semifinals, final };
}

export function buildNbaBracket(games: readonly ScoresGame[], standings: NbaStandings, year: number): NbaBracket {
  const west = buildConference(games, 'West', standings);
  const east = buildConference(games, 'East', standings);
  const finals = toSeries('finals', collectSeries(games, 'finals'), getWinner(west.final), getWinner(east.final));
  return { season: `${year - 1}-${`${year}`.slice(-2)}`, west, east, finals, champion: finals.winner };
}

// The furthest series the team has reached, or null when it isn't in the bracket.
export function findLatestSeries({ west, east, finals }: NbaBracket, code: NbaTeamCode): NbaSeries | null {
  const latestFirst = [finals, west.final, east.final, ...west.semifinals, ...east.semifinals, ...west.firstRound, ...east.firstRound];
  return latestFirst.find(({ top, bottom }) => top?.code === code || bottom?.code === code) ?? null;
}
