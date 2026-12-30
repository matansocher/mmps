import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { getDateString } from '@core/utils';
import { findLatestSeries, getNbaGamesByDate, getNbaPlayoffs, getNbaStandings, getNbaTeamGames, NBA_TEAM_CODES, NBA_TEAMS } from '@shared/nba';
import type { NbaBracket, NbaConference, NbaGame, NbaPlayoffs, NbaSeries, NbaStandings, NbaStandingsRow, NbaTeamCode } from '@shared/nba';

// The first postseason 365Scores still has games for.
const FIRST_PLAYOFFS_YEAR = 2025;
const POSTSEASON_FIRST_MONTH = 4;
const NEW_SEASON_MONTH = 10;

const schema = z.object({
  action: z
    .enum(['games', 'standings', 'playoffs'])
    .describe(
      'games: results, live scores and fixtures. standings: where teams stand right now (the conference table, or the playoff bracket once the playoffs start). playoffs: the playoff bracket.',
    ),
  team: z.enum(NBA_TEAM_CODES).optional().describe('The NBA team the user asked about, e.g. LAL for the Lakers. Omit when the question is about the whole league.'),
  conference: z.enum(['East', 'West']).optional().describe('Only for standings: the conference the user asked about, when no team is given. Omit for both tables.'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('Only for games: a specific day in Israel time, YYYY-MM-DD. US evening games fall on the next morning in Israel, so "last night\'s games" are on today\'s date.'),
  table: z.boolean().optional().describe('Only for standings: true when the user explicitly wants the regular season table even though the playoffs are on.'),
  year: z.number().int().min(FIRST_PLAYOFFS_YEAR).optional().describe('Only for playoffs: the year the playoffs were played in. Omit for the current season.'),
});

export type NbaPlayoffsToolResult = {
  readonly bracket: NbaBracket;
  readonly playIn: readonly NbaGame[];
  readonly team?: NbaTeamCode;
  readonly teamSeries?: NbaSeries | null;
  readonly isTeamEliminated?: boolean;
};

export type NbaStandingsToolResult = {
  readonly standings: Partial<NbaStandings>;
  readonly team?: NbaStandingsRow;
};

function toPlayoffsResult({ bracket, playIn }: NbaPlayoffs, team?: NbaTeamCode): NbaPlayoffsToolResult {
  if (!team) return { bracket, playIn };
  const teamSeries = findLatestSeries(bracket, team);
  return { bracket, playIn, team, teamSeries, ...(teamSeries ? { isTeamEliminated: teamSeries.winner !== null && teamSeries.winner !== team } : {}) };
}

function getToday(): { readonly today: string; readonly year: number; readonly month: number } {
  const today = getDateString();
  const [year, month] = today.split('-').map(Number);
  return { today, year, month };
}

async function getGames(team?: NbaTeamCode, date?: string) {
  if (team && !date) {
    return { team: NBA_TEAMS[team].name, ...(await getNbaTeamGames(team)) };
  }
  const day = date ?? getToday().today;
  return { date: day, games: await getNbaGamesByDate(day, team) };
}

async function getStandings(team?: NbaTeamCode, requestedConference?: NbaConference, table?: boolean): Promise<NbaPlayoffsToolResult | NbaStandingsToolResult | string> {
  const { year, month } = getToday();
  if (!table && month >= POSTSEASON_FIRST_MONTH && month < NEW_SEASON_MONTH) {
    const playoffs = await getNbaPlayoffs(year);
    if (playoffs?.hasStarted) return toPlayoffsResult(playoffs, team);
  }
  const standings = await getNbaStandings();
  if (!standings) return 'No NBA standings are available right now.';
  const conference = team ? NBA_TEAMS[team].conference : requestedConference;
  if (!conference) return { standings };
  const rows = standings[conference];
  return { standings: { [conference]: rows }, ...(team ? { team: rows.find(({ code }) => code === team) } : {}) };
}

async function getPlayoffs(team?: NbaTeamCode, requestedYear?: number) {
  const today = getToday();
  // From October on, the current season's playoffs are next year's.
  const year = requestedYear ?? (today.month >= NEW_SEASON_MONTH ? today.year + 1 : today.year);
  const playoffs = await getNbaPlayoffs(year);
  return playoffs ? toPlayoffsResult(playoffs, team) : `The ${year} NBA playoffs have no games yet. They usually start in mid-April.`;
}

async function runner({ action, team, conference, date, table, year }: z.infer<typeof schema>) {
  switch (action) {
    case 'games':
      return getGames(team, date);
    case 'standings':
      return getStandings(team, conference, table);
    case 'playoffs':
      return getPlayoffs(team, year);
  }
}

export const nbaTool = tool(runner, {
  name: 'nba',
  description: `Get NBA team results, live scores, fixtures, conference standings and the playoff bracket. For Deni Avdija's personal stats use makavdia instead.
Rules:
- "What was the last score of X?" -> games with team; the answer is the first item of lastResults. If live is not empty, also mention the game in progress, and never present it as a final result.
- "Where do X stand?" -> standings with team. Reply with the conference position, record, games behind the leader and streak. zone (Playoffs / Play-In) is the current spot, not a clinched one.
- When the result has standings, an image of the full table of every conference in it is sent automatically right before your reply, so do NOT reproduce the table in text. Without a specific team, reply in 2-3 short lines: the leader of each conference shown and the gap to second place.
- games results have no image, so never say that one was sent.
- When the result has a bracket, an image of the whole playoff tree is sent automatically right before your reply, so do NOT reproduce the tree in text. Reply in 1-3 short lines: the round, opponent and series score of the team asked about and whether it is eliminated (teamSeries is its latest series), or the main storyline. teamSeries null means the team is not in the bracket; check playIn for its play-in games.
- Null teams in the bracket are not decided yet. Dates and times are in Israel time.
- Translate team names to the user's language.`,
  schema,
});
