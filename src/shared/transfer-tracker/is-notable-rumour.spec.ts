import type { RumourClub, TransferRumour } from '@services/transfer-tracker';
import { isNotableRumour } from './is-notable-rumour';

const PREMIER_LEAGUE: RumourClub = { name: 'Arsenal', league: 'Premier League', leagueId: 8 };
const BRAZIL: RumourClub = { name: 'Santos', league: 'Serie A Brazil', leagueId: 648 };

function createRumour(overrides: Partial<TransferRumour>): TransferRumour {
  return { status: 'rumour', probability: 50, prominence: 60, marketValueEur: 10_000_000, fromClub: BRAZIL, toClub: PREMIER_LEAGUE, ...overrides } as TransferRumour;
}

describe('isNotableRumour()', () => {
  test.each<{ case: string; rumour: Partial<TransferRumour>; expected: boolean }>([
    { case: 'a notable player arriving in a top-5 league', rumour: {}, expected: true },
    { case: 'a notable player leaving a top-5 league', rumour: { fromClub: PREMIER_LEAGUE, toClub: BRAZIL }, expected: true },
    { case: 'a move outside the top-5 leagues', rumour: { toClub: BRAZIL }, expected: false },
    { case: 'a move with unknown clubs', rumour: { fromClub: null, toClub: null }, expected: false },
    { case: 'a player at the prominence floor', rumour: { prominence: 50 }, expected: true },
    { case: 'a little-known, low-value player', rumour: { prominence: 49, marketValueEur: 19_999_999 }, expected: false },
    { case: 'a little-known player at the market value floor', rumour: { prominence: 0, marketValueEur: 20_000_000 }, expected: true },
    { case: 'a move at the probability floor', rumour: { probability: 30 }, expected: true },
    { case: 'a long shot', rumour: { probability: 29, marketValueEur: 30_000_000 }, expected: false },
    { case: 'a big-money move at its lower probability floor', rumour: { probability: 10, marketValueEur: 30_000_001 }, expected: true },
    { case: 'a big-money move with almost no chance', rumour: { probability: 9, marketValueEur: 120_000_000 }, expected: false },
    { case: 'a long shot with no known market value', rumour: { probability: 5, marketValueEur: null }, expected: false },
    { case: 'a collapsed deal of a notable player', rumour: { status: 'collapsed', probability: 2 }, expected: true },
    { case: 'a collapsed deal of a little-known player', rumour: { status: 'collapsed', probability: 2, prominence: 7 }, expected: false },
  ])('should return $expected for $case', ({ rumour, expected }) => {
    expect(isNotableRumour(createRumour(rumour))).toEqual(expected);
  });
});
