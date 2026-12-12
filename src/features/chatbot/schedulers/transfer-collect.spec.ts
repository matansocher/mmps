import { getLiveRumours } from '@services/transfer-tracker';
import type { RumourClub, TransferRumour } from '@services/transfer-tracker';
import { getLastSeenAt, getSentRumourKeys, setLastSeenAt, upsertPendingRumours } from '@shared/transfer-tracker';
import { transferCollect } from './transfer-collect';

vi.mock('@services/transfer-tracker', async (importOriginal) => ({ ...(await importOriginal<typeof import('@services/transfer-tracker')>()), getLiveRumours: vi.fn() }));
vi.mock('@shared/transfer-tracker', () => ({
  getLastSeenAt: vi.fn(),
  getSentRumourKeys: vi.fn(),
  setLastSeenAt: vi.fn(),
  upsertPendingRumours: vi.fn(),
}));

const PREMIER_LEAGUE: RumourClub = { name: 'Arsenal', league: 'Premier League', leagueId: 8 };
const BRAZIL: RumourClub = { name: 'Santos', league: 'Serie A Brazil', leagueId: 648 };

function createRumour(overrides: Partial<TransferRumour> = {}): TransferRumour {
  return {
    id: 'player-to-arsenal',
    status: 'rumour',
    type: 'Transfer',
    probability: 50,
    confidence: null,
    probabilityBand: null,
    reportedAt: '2026-08-10T10:00:00.000Z',
    daysAgo: 0,
    summary: null,
    gateSummary: null,
    playerName: 'Player',
    playerAge: 24,
    playerNationality: null,
    playerPosition: null,
    prominence: 60,
    marketValueEur: 10_000_000,
    feeLabel: null,
    fromClub: BRAZIL,
    toClub: PREMIER_LEAGUE,
    primarySource: null,
    sourceUrl: null,
    ...overrides,
  };
}

function collectedIds(): string[] {
  return vi.mocked(upsertPendingRumours).mock.calls.flatMap(([rumours]) => rumours.map(({ rumourId }) => rumourId));
}

describe('transferCollect()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getLastSeenAt).mockResolvedValue(new Date('2026-08-10T00:00:00.000Z'));
    vi.mocked(getSentRumourKeys).mockResolvedValue(new Set());
  });

  test.each<{ case: string; rumour: Partial<TransferRumour>; collected: boolean }>([
    { case: 'a notable player arriving in a top-5 league', rumour: {}, collected: true },
    { case: 'a notable player leaving a top-5 league', rumour: { fromClub: PREMIER_LEAGUE, toClub: BRAZIL }, collected: true },
    { case: 'a move outside the top-5 leagues', rumour: { toClub: BRAZIL }, collected: false },
    { case: 'a move with unknown clubs', rumour: { fromClub: null, toClub: null }, collected: false },
    { case: 'a player at the prominence floor', rumour: { prominence: 50 }, collected: true },
    { case: 'a little-known, low-value player', rumour: { prominence: 49, marketValueEur: 19_999_999 }, collected: false },
    { case: 'a little-known player at the market value floor', rumour: { prominence: 0, marketValueEur: 20_000_000 }, collected: true },
    { case: 'a move at the probability floor', rumour: { probability: 30 }, collected: true },
    { case: 'a long shot', rumour: { probability: 29, marketValueEur: 30_000_000 }, collected: false },
    { case: 'a big-money long shot', rumour: { probability: 5, marketValueEur: 30_000_001 }, collected: true },
    { case: 'a long shot with no known market value', rumour: { probability: 5, marketValueEur: null }, collected: false },
  ])('should return collected=$collected for $case', async ({ rumour, collected }) => {
    vi.mocked(getLiveRumours).mockResolvedValue([createRumour(rumour)]);

    await transferCollect();

    expect(collectedIds()).toEqual(collected ? ['player-to-arsenal'] : []);
  });

  it('should skip a stage that was already announced but collect the same rumour at a new stage', async () => {
    vi.mocked(getSentRumourKeys).mockResolvedValue(new Set(['settled:agreed', 'advanced:agreed']));
    vi.mocked(getLiveRumours).mockResolvedValue([createRumour({ id: 'settled', status: 'agreed' }), createRumour({ id: 'advanced', status: 'confirmed' })]);

    await transferCollect();

    expect(collectedIds()).toEqual(['advanced']);
  });

  it('should request only rumours after the cursor and advance it to the newest report, even a non-qualifying one', async () => {
    vi.mocked(getLiveRumours).mockResolvedValue([
      createRumour({ reportedAt: '2026-08-10T10:00:00.000Z' }),
      createRumour({ id: 'minor', toClub: BRAZIL, reportedAt: '2026-08-10T12:00:00.000Z' }),
      createRumour({ id: 'older', reportedAt: '2026-08-10T11:00:00.000Z' }),
    ]);

    await transferCollect();

    expect(getLiveRumours).toHaveBeenCalledWith({ sinceIso: '2026-08-10T00:00:00.000Z' });
    expect(setLastSeenAt).toHaveBeenCalledWith(new Date('2026-08-10T12:00:00.000Z'));
  });

  it('should fetch without a lower bound on the first run', async () => {
    vi.mocked(getLastSeenAt).mockResolvedValue(null);
    vi.mocked(getLiveRumours).mockResolvedValue([]);

    await transferCollect();

    expect(getLiveRumours).toHaveBeenCalledWith({ sinceIso: undefined });
    expect(setLastSeenAt).not.toHaveBeenCalled();
  });

  it('should not advance the cursor when storing the rumours fails, so they are collected again', async () => {
    vi.mocked(getLiveRumours).mockResolvedValue([createRumour()]);
    vi.mocked(upsertPendingRumours).mockRejectedValue(new Error('mongo down'));

    await transferCollect();

    expect(setLastSeenAt).not.toHaveBeenCalled();
  });
});
