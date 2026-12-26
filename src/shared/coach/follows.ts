import { COMPETITION_IDS_MAP } from '@services/scores-365';
import type { CompetitionDetails } from '@services/scores-365';
import type { SubscriptionFollows } from './types';

// A subscription that never picked anything follows every league.
export function isFollowingAllLeagues(follows: SubscriptionFollows | null | undefined): boolean {
  if (!follows?.customLeagues) {
    return true;
  }
  return !follows.customLeagues.length && !follows.customTeams?.length;
}

export function getFollowedLeagueIds(follows: SubscriptionFollows | null | undefined): number[] {
  return isFollowingAllLeagues(follows) ? Object.values(COMPETITION_IDS_MAP) : [...(follows?.customLeagues ?? [])];
}

// Keeps every match of a followed league, and only the followed teams' matches of any other league.
export function filterFollowedMatches(summaryDetails: CompetitionDetails[], follows: SubscriptionFollows | null | undefined): CompetitionDetails[] {
  if (isFollowingAllLeagues(follows)) {
    return summaryDetails;
  }
  const leagueIds = new Set(getFollowedLeagueIds(follows));
  const teamIds = new Set(follows?.customTeams?.map(({ id }) => id));
  return summaryDetails.flatMap((details) => {
    if (leagueIds.has(details.competition.id)) {
      return [details];
    }
    const matches = details.matches.filter(({ homeCompetitor, awayCompetitor }) => teamIds.has(homeCompetitor.id) || teamIds.has(awayCompetitor.id));
    return matches.length ? [{ ...details, matches }] : [];
  });
}
