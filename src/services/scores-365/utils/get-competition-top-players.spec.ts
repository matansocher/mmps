import axios from 'axios';
import { getCompetitionTopPlayers } from './get-competition-top-players';

vi.mock('axios');

const createRow = (id: number, name: string, competitorId: number, stats: Record<number, string>, order: number[]) => ({
  position: 0,
  entity: { id, name, competitorId },
  stats: order.map((typeId) => ({ typeId, value: stats[typeId] })),
});

const goalsTable = {
  id: 1,
  name: 'Goals',
  rows: [
    createRow(1, 'Haaland', 110, { 1: '15', 10: '1' }, [1, 10]),
    createRow(2, 'Jackson', 109, { 1: '9', 10: '0' }, [1, 10]),
    createRow(3, 'Isak', 108, { 1: '9', 10: '2' }, [1, 10]),
    createRow(4, 'Barnes', 999, { 1: '8', 10: '0' }, [1, 10]),
  ],
};
const assistsTable = { id: 3, name: 'Assists', rows: [createRow(5, 'Rice', 110, { 2: '6', 44: '3.22' }, [2, 44])] };
const penaltiesTable = { id: 3, name: 'Penalties Scored', rows: [createRow(1, 'Haaland', 110, { 10: '1' }, [10])] };

function mockStats(athletesStats: unknown) {
  vi.mocked(axios.get).mockResolvedValue({
    data: {
      competitions: [{ id: 7, name: 'Premier League' }],
      competitors: [
        { id: 110, name: 'Manchester City' },
        { id: 109, name: 'Aston Villa' },
        { id: 108, name: 'Liverpool' },
      ],
      stats: { athletesStats },
    },
  });
}

describe('getCompetitionTopPlayers()', () => {
  test.each([
    { shape: 'wrapped in tables', athletesStats: { tables: [goalsTable, assistsTable] } },
    { shape: 'a bare array', athletesStats: [goalsTable, assistsTable] },
  ])('should return scorers with shared ranks when athletesStats is $shape', async ({ athletesStats }) => {
    mockStats(athletesStats);

    const result = await getCompetitionTopPlayers(7, 'goals');

    expect(result).toEqual({
      competition: { id: 7, name: 'Premier League' },
      stat: 'goals',
      players: [
        { rank: 1, id: 1, name: 'Haaland', teamId: 110, team: 'Manchester City', value: 15, penalties: 1 },
        { rank: 2, id: 2, name: 'Jackson', teamId: 109, team: 'Aston Villa', value: 9, penalties: 0 },
        { rank: 2, id: 3, name: 'Isak', teamId: 108, team: 'Liverpool', value: 9, penalties: 2 },
        { rank: 4, id: 4, name: 'Barnes', teamId: 999, team: undefined, value: 8, penalties: 0 },
      ],
    });
  });

  it('should return assisters', async () => {
    mockStats({ tables: [goalsTable, assistsTable] });

    const result = await getCompetitionTopPlayers(7, 'assists');

    expect(result?.players).toEqual([{ rank: 1, id: 5, name: 'Rice', teamId: 110, team: 'Manchester City', value: 6, penalties: undefined }]);
  });

  test.each([
    { description: 'another stat reuses the assists table id', athletesStats: { tables: [goalsTable, penaltiesTable] } },
    { description: 'the competition has no stats', athletesStats: { filters: [] } },
    { description: 'the stats list is empty', athletesStats: [] },
    { description: 'stats are missing', athletesStats: undefined },
  ])('should return null when $description', async ({ athletesStats }) => {
    mockStats(athletesStats);

    await expect(getCompetitionTopPlayers(7, 'assists')).resolves.toBeNull();
  });
});
