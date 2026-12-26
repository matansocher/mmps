import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { MY_USER_ID } from '@core/config';
import { COMPETITION_IDS_MAP, COMPETITIONS, searchCompetitors } from '@services/scores-365';
import type { Competitor } from '@services/scores-365';
import { getFollowedLeagueIds, getSubscription, saveSubscriptionPreferences } from '@shared/coach';
import type { SubscriptionFollows } from '@shared/coach';
import { competitionSchema, getCompetitionKey } from './competition-schema';

const chatId = MY_USER_ID;

const schema = z.object({
  action: z
    .enum(['list', 'follow', 'unfollow', 'hide_results', 'show_results'])
    .describe('list = show the current settings, follow = add leagues/teams, unfollow = remove leagues/teams, hide_results = cover results to avoid spoilers, show_results = show results openly'),
  leagues: z.array(competitionSchema).optional().describe('The leagues to follow or unfollow'),
  teams: z.array(z.string().trim().min(2)).optional().describe('The team names to follow or unfollow, in English, e.g. "Barcelona"'),
});

type FollowsInput = {
  readonly leagueIds: readonly number[];
  readonly teamNames: readonly string[];
};

function getVisibleLeagueIds(follows: SubscriptionFollows | null): number[] {
  const followedIds = getFollowedLeagueIds(follows);
  return COMPETITIONS.map(({ id }) => id).filter((id) => followedIds.includes(id));
}

function describeFollows(follows: SubscriptionFollows | null) {
  const leagueIds = getVisibleLeagueIds(follows);
  return {
    allLeagues: leagueIds.length === COMPETITIONS.length,
    leagues: leagueIds.map((id) => getCompetitionKey(id)),
    teams: (follows?.customTeams ?? []).map(({ name }) => name),
  };
}

function findByName<T extends Competitor>(teams: readonly T[], name: string): T | undefined {
  return teams.find((team) => team.name.toLowerCase() === name.toLowerCase());
}

async function resolveTeam(name: string): Promise<Competitor | undefined> {
  const results = await searchCompetitors(name);
  // Results are sorted by popularity, so the first one is the best guess when no name matches exactly.
  return findByName(results, name) ?? results[0];
}

function findFollowedTeam(teams: readonly Competitor[], name: string): Competitor | undefined {
  const partialMatches = teams.filter((team) => team.name.toLowerCase().includes(name.toLowerCase()));
  return findByName(teams, name) ?? (partialMatches.length === 1 ? partialMatches[0] : undefined);
}

async function handleFollow(current: SubscriptionFollows | null, { leagueIds, teamNames }: FollowsInput): Promise<string> {
  const resolved = await Promise.all(teamNames.map(resolveTeam));
  const teamsNotFound = teamNames.filter((_, index) => !resolved[index]);
  const matchedTeams = resolved.flatMap((team) => (team ? [{ id: team.id, name: team.name }] : []));
  if (!leagueIds.length && !matchedTeams.length) {
    return JSON.stringify({ success: false, error: 'No matching teams were found, nothing was changed.', teamsNotFound });
  }

  const teamsById = new Map([...(current?.customTeams ?? []), ...matchedTeams].map((team) => [team.id, team]));
  const updated: SubscriptionFollows = {
    customLeagues: [...new Set([...getFollowedLeagueIds(current), ...leagueIds])],
    customTeams: [...teamsById.values()],
  };
  await saveSubscriptionPreferences(chatId, updated);
  return JSON.stringify({ success: true, matchedTeams: matchedTeams.map(({ name }) => name), teamsNotFound, following: describeFollows(updated) });
}

async function handleUnfollow(current: SubscriptionFollows | null, { leagueIds, teamNames }: FollowsInput): Promise<string> {
  const currentTeams = current?.customTeams ?? [];
  const matches = teamNames.map((name) => findFollowedTeam(currentTeams, name));
  const teamsNotFound = teamNames.filter((_, index) => !matches[index]);
  const removedTeamIds = new Set(matches.map((team) => team?.id));
  if (!leagueIds.length && teamsNotFound.length === teamNames.length) {
    return JSON.stringify({ success: false, error: 'None of these teams matches exactly one followed team, nothing was changed.', teamsNotFound, following: describeFollows(current) });
  }

  const updated: SubscriptionFollows = {
    customLeagues: getFollowedLeagueIds(current).filter((id) => !leagueIds.includes(id)),
    customTeams: currentTeams.filter(({ id }) => !removedTeamIds.has(id)),
  };
  // Checked on the raw ids: an empty selection would otherwise count as following every league.
  const isEmpty = !updated.customTeams?.length && !COMPETITIONS.some(({ id }) => updated.customLeagues?.includes(id));
  if (isEmpty) {
    return JSON.stringify({ success: false, error: 'At least one league or team must stay followed, nothing was changed.', following: describeFollows(current) });
  }
  await saveSubscriptionPreferences(chatId, updated);
  return JSON.stringify({ success: true, teamsNotFound, following: describeFollows(updated) });
}

async function runner({ action, leagues = [], teams = [] }: z.infer<typeof schema>): Promise<string> {
  const current = await getSubscription(chatId);
  if (action === 'list') {
    return JSON.stringify({ success: true, following: describeFollows(current), hideResults: !!current?.hideResults });
  }
  if (action === 'hide_results' || action === 'show_results') {
    const hideResults = action === 'hide_results';
    await saveSubscriptionPreferences(chatId, { hideResults });
    return JSON.stringify({ success: true, hideResults });
  }
  if (!leagues.length && !teams.length) {
    return JSON.stringify({ success: false, error: `At least one league or team is required to ${action}.` });
  }
  const input: FollowsInput = { leagueIds: leagues.map((league) => COMPETITION_IDS_MAP[league]), teamNames: teams };
  return action === 'follow' ? handleFollow(current, input) : handleUnfollow(current, input);
}

export const footballFollowsTool = tool(runner, {
  name: 'football_follows',
  description: `Manage the user's two daily football updates (12:59 and 23:59): which leagues and teams appear, and whether results are hidden to avoid spoilers. The settings also apply to the Coach bot's daily updates.
Rules:
- An update includes every match of a followed league, plus the matches of followed teams in any other supported league.
- allLeagues = true means every supported league is included, which is also the default.
- Following a team does not narrow anything: while its league is followed, all the other matches of that league still appear. To get only a team's matches, follow the team and then unfollow the leagues.
- Put every league and team of one request in a single call, never in parallel calls. To switch to "only X", first follow X, then unfollow the rest.
- After following a team, tell the user the matched team name, so they can correct a wrong match.
- At least one league or team must stay followed.
- hide_results covers the results in the daily updates until the user taps them. Matches that have not started are always shown normally. Results the user asks for in the chat are not covered.`,
  schema,
});
