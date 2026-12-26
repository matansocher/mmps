import type { CompetitionDetails } from '@services/scores-365';
import { filterFollowedMatches } from './follows';

function createDetails(competitionId: number, ...teamPairs: [number, number][]): CompetitionDetails {
  const matches = teamPairs.map(([home, away]) => ({ id: home * 1000 + away, homeCompetitor: { id: home }, awayCompetitor: { id: away } }));
  return { competition: { id: competitionId, name: `League ${competitionId}` }, matches } as unknown as CompetitionDetails;
}

describe('filterFollowedMatches()', () => {
  const summary = [createDetails(7, [104, 105], [106, 108]), createDetails(11, [131, 132], [140, 141])];
  const team = { id: 132, name: 'FC Barcelona' };

  test.each([
    { name: 'no subscription', follows: null, expected: summary },
    { name: 'no selection', follows: {}, expected: summary },
    { name: 'an empty league selection', follows: { customLeagues: [] }, expected: summary },
    { name: 'a team on top of all leagues', follows: { customTeams: [team] }, expected: summary },
    { name: 'one league', follows: { customLeagues: [7] }, expected: [summary[0]] },
    { name: 'only a team', follows: { customLeagues: [], customTeams: [team] }, expected: [createDetails(11, [131, 132])] },
    { name: 'a league and a team from another league', follows: { customLeagues: [7], customTeams: [team] }, expected: [summary[0], createDetails(11, [131, 132])] },
    { name: 'a league and a team inside it', follows: { customLeagues: [11], customTeams: [team] }, expected: [summary[1]] },
  ])('should keep the right matches when following $name', ({ follows, expected }) => {
    expect(filterFollowedMatches(summary, follows)).toEqual(expected);
  });
});
