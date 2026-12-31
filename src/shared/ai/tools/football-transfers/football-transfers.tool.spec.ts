import { getLiveRumours } from '@services/transfer-tracker';
import type { TransferRumour } from '@services/transfer-tracker';
import { footballTransfersTool } from './football-transfers.tool';

vi.mock('@services/transfer-tracker', async (importOriginal) => ({ ...(await importOriginal<typeof import('@services/transfer-tracker')>()), getLiveRumours: vi.fn() }));

function createRumour(playerName: string, from: string, to: string, overrides: Partial<TransferRumour> = {}): TransferRumour {
  return {
    playerName,
    status: 'rumour',
    probability: 50,
    prominence: 60,
    marketValueEur: null,
    fromClub: { name: from, league: 'La Liga', leagueId: 564 },
    toClub: { name: to, league: 'Premier League', leagueId: 8 },
    primarySource: null,
    ...overrides,
  } as TransferRumour;
}

const RUMOURS = [
  createRumour('Julián Álvarez', 'Atlético de Madrid', 'Arsenal', { probability: 20 }),
  createRumour('Martin Ødegaard', 'Arsenal', 'Paris Saint-Germain', { probability: 5 }),
  createRumour('Marcus Rashford', 'FC Barcelona', 'Manchester United', { probability: 80, status: 'agreed' }),
];

type TransfersQuery = {
  readonly player?: string;
  readonly club?: string;
  readonly direction?: 'in' | 'out';
  readonly status?: 'agreed';
};

async function search(query: TransfersQuery) {
  const { total, transfers } = JSON.parse(await footballTransfersTool.invoke(query));
  return { total, players: transfers.map(({ player }: { player: string }) => player) };
}

describe('footballTransfersTool', () => {
  beforeEach(() => {
    vi.mocked(getLiveRumours).mockReset().mockResolvedValue(RUMOURS);
  });

  test.each([
    { case: 'a player without accents', query: { player: 'alvarez' }, players: ['Julián Álvarez'] },
    { case: 'a player with a special letter', query: { player: 'Odegaard' }, players: ['Martin Ødegaard'] },
    { case: 'a club without punctuation', query: { club: 'Paris Saint Germain' }, players: ['Martin Ødegaard'] },
    { case: 'a club on either side, most likely first', query: { club: 'Arsenal' }, players: ['Julián Álvarez', 'Martin Ødegaard'] },
    { case: 'arrivals', query: { club: 'Arsenal', direction: 'in' as const }, players: ['Julián Álvarez'] },
    { case: 'departures', query: { club: 'Arsenal', direction: 'out' as const }, players: ['Martin Ødegaard'] },
    { case: 'a deal stage', query: { status: 'agreed' as const }, players: ['Marcus Rashford'] },
    { case: 'a player and a club that do not match', query: { player: 'Rashford', club: 'Arsenal' }, players: [] },
    { case: 'a general question, notable moves only', query: {}, players: ['Marcus Rashford'] },
  ])('should find $case', async ({ query, players }) => {
    expect(await search(query)).toEqual({ total: players.length, players });
  });

  it('should cap the list but report the full count', async () => {
    vi.mocked(getLiveRumours).mockResolvedValue(Array.from({ length: 20 }, (_, index) => createRumour(`Player ${index}`, 'Arsenal', 'Chelsea')));

    const { total, players } = await search({ club: 'Chelsea' });

    expect(total).toEqual(20);
    expect(players).toHaveLength(15);
  });
});
