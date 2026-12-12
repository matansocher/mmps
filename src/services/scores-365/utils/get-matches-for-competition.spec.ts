import type { Competition, MatchDetails } from '../interface';
import { getMatchDetails } from './get-match-details';
import { getMatchesForCompetition } from './get-matches-for-competition';
import { scores365Get } from './scores-365-get';

vi.mock('./scores-365-get', () => ({ scores365Get: vi.fn() }));
vi.mock('./get-match-details', () => ({ getMatchDetails: vi.fn() }));

const competition = { id: 42 } as Competition;

function mockGames(games: unknown[]) {
  vi.mocked(scores365Get).mockResolvedValue({ data: { games } } as Awaited<ReturnType<typeof scores365Get>>);
}

describe('getMatchesForCompetition()', () => {
  const games = [
    { id: 1, startTime: '2026-09-25T12:00:00Z' },
    { id: 2, startTime: '2026-09-25T13:00:00Z' },
    { id: 3, startTime: '2026-09-28T13:00:00Z' },
  ];

  beforeEach(() => {
    vi.mocked(getMatchDetails).mockReset();
  });

  it('should keep the matches of the day whose details loaded', async () => {
    mockGames(games);
    vi.mocked(getMatchDetails).mockImplementation(async (id) => (id === 1 ? ({ id } as MatchDetails) : null));

    expect(await getMatchesForCompetition(competition, '2026-09-25')).toEqual({ competition, matches: [{ id: 1 }] });
    expect(getMatchDetails).toHaveBeenCalledTimes(2);
  });

  it('should throw when the details of every match failed', async () => {
    mockGames(games);
    vi.mocked(getMatchDetails).mockResolvedValue(null);

    await expect(getMatchesForCompetition(competition, '2026-09-25')).rejects.toThrow('all 2 matches');
  });

  it('should return no matches on a day without any', async () => {
    mockGames(games);

    expect(await getMatchesForCompetition(competition, '2026-09-26')).toEqual({ competition, matches: [] });
  });
});
