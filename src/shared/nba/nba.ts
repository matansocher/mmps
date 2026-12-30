import { parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getDateString } from '@core/utils';
import { getCompetitorGames, getGamesByDate, getStandings, NBA_COMPETITION_ID } from '@services/scores-365';
import type { ScoresGame, ScoresStandings } from '@services/scores-365';
import { buildNbaBracket } from './build-bracket';
import { getNbaTeamCode, NBA_TEAMS } from './teams';
import type { NbaConference, NbaTeamCode } from './teams';
import type { NbaGame, NbaGameStatus, NbaPlayoffs, NbaStandings, NbaStandingsRow, NbaTeamGames } from './types';

const MAX_TEAM_GAMES = 5;
// 365Scores numbers NBA seasons by their final year: 86 is 2025-26.
const SEASON_NUM_OFFSET = 1940;
const PLAY_IN_STAGE = 'Play-In';
const PLAYOFF_STAGES = ['1st Round', 'Conference Semi Finals', 'Conference Finals', 'Finals'];
const POSTSEASON_STAGES = [PLAY_IN_STAGE, ...PLAYOFF_STAGES];
// Loaded separately, because 365Scores answers with no games when asked for the whole postseason at once.
const POSTSEASON_MONTHS = [
  ['04-10', '04-30'],
  ['05-01', '05-31'],
  ['06-01', '06-30'],
] as const;

const STATUS_BY_GROUP: Readonly<Record<number, NbaGameStatus>> = { 2: 'scheduled', 3: 'live', 4: 'final' };

function getStatus({ statusGroup }: ScoresGame): NbaGameStatus {
  return STATUS_BY_GROUP[statusGroup] ?? 'other';
}

function toNbaGame(game: ScoresGame): NbaGame {
  const status = getStatus(game);
  const toScore = (score?: number) => (status === 'scheduled' || score === undefined || score < 0 ? null : score);
  return {
    id: game.id,
    date: formatInTimeZone(game.startTime, DEFAULT_TIMEZONE, 'yyyy-MM-dd'),
    time: formatInTimeZone(game.startTime, DEFAULT_TIMEZONE, 'HH:mm'),
    home: game.homeCompetitor.name,
    away: game.awayCompetitor.name,
    homeScore: toScore(game.homeCompetitor.score),
    awayScore: toScore(game.awayCompetitor.score),
    status,
    statusText: game.statusText,
    stage: game.stageName,
  };
}

const byStartTime = (a: ScoresGame, b: ScoresGame) => Date.parse(a.startTime) - Date.parse(b.startTime);

export async function getNbaGamesByDate(date: string, team?: NbaTeamCode): Promise<NbaGame[]> {
  const games = await getGamesByDate({ date: parseISO(date), competitionIds: [NBA_COMPETITION_ID] });
  const teamId = team && NBA_TEAMS[team].id;
  return games
    .filter(({ homeCompetitor, awayCompetitor }) => !teamId || homeCompetitor.id === teamId || awayCompetitor.id === teamId)
    .sort(byStartTime)
    .map(toNbaGame);
}

export async function getNbaTeamGames(team: NbaTeamCode): Promise<NbaTeamGames> {
  const teamId = NBA_TEAMS[team].id;
  // Today's games are loaded too, so a game in progress isn't missed.
  const lists = await Promise.all([getCompetitorGames(teamId, 'results'), getCompetitorGames(teamId, 'fixtures'), getGamesByDate({ date: parseISO(getDateString()), competitorIds: [teamId] })]);
  const unique = new Map(lists.flat().map((game) => [game.id, game]));
  const games = [...unique.values()].filter(({ competitionId }) => competitionId === NBA_COMPETITION_ID).sort(byStartTime);
  const withStatus = (status: NbaGameStatus) => games.filter((game) => getStatus(game) === status).map(toNbaGame);
  return {
    live: withStatus('live'),
    lastResults: withStatus('final').reverse().slice(0, MAX_TEAM_GAMES),
    upcoming: withStatus('scheduled').slice(0, MAX_TEAM_GAMES),
  };
}

function toNbaStandings({ rows, destinations }: ScoresStandings): NbaStandings {
  const zones = new Map((destinations ?? []).map(({ num, name, color }) => [num, { name, color }]));
  const getRows = (conference: NbaConference): NbaStandingsRow[] =>
    rows
      .flatMap((row) => {
        const code = getNbaTeamCode(row.competitor.id);
        if (!code || !row.position || NBA_TEAMS[code].conference !== conference) return [];
        const zone = row.destinationNum === undefined ? undefined : zones.get(row.destinationNum);
        return [
          {
            position: row.position,
            code,
            team: row.competitor.name,
            wins: row.gamesWon,
            losses: row.gamesLost,
            pct: row.pct,
            gamesBehind: row.gamesBehind,
            streak: row.formattedStrike,
            last10: row.lastX,
            homeRecord: row.homeRecord,
            awayRecord: row.awayRecord,
            zone: zone?.name,
            zoneColor: zone?.color,
          },
        ];
      })
      .sort((a, b) => a.position - b.position);
  return { East: getRows('East'), West: getRows('West') };
}

export async function getNbaStandings(year?: number): Promise<NbaStandings | null> {
  const standings = await getStandings(NBA_COMPETITION_ID, undefined, year && year - SEASON_NUM_OFFSET);
  return standings && toNbaStandings(standings);
}

// Null until the postseason games of that year are published.
export async function getNbaPlayoffs(year: number): Promise<NbaPlayoffs | null> {
  const months = await Promise.all(
    POSTSEASON_MONTHS.map(([start, end]) => getGamesByDate({ date: parseISO(`${year}-${start}`), endDate: parseISO(`${year}-${end}`), competitionIds: [NBA_COMPETITION_ID] })),
  );
  // Some regular season games are labelled with a playoff stage, but under another season number.
  const games = months.flat().filter(({ seasonNum, stageName }) => seasonNum === year - SEASON_NUM_OFFSET && POSTSEASON_STAGES.includes(stageName ?? ''));
  if (!games.length) return null;
  const standings = await getNbaStandings(year);
  if (!standings) return null;
  return {
    bracket: buildNbaBracket(games, standings, year),
    playIn: games
      .filter(({ stageName }) => stageName === PLAY_IN_STAGE)
      .sort(byStartTime)
      .map(toNbaGame),
    hasStarted: games.some((game) => ['live', 'final'].includes(getStatus(game))),
  };
}
