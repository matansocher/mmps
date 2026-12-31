import { getLiveRumours } from './api';

function mockRows(rows: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(rows), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('getLiveRumours()', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should flatten a full row', async () => {
    mockRows([
      {
        id: 'player-to-club',
        status: 'rumour',
        probability: 60,
        confidence: 'high',
        reported_at: '2025-01-01T10:00:00Z',
        days_ago: 1,
        type: 'Transfer',
        summary: 'A summary',
        gateSummary: 'Talks',
        probabilityBand: 'LIKELY',
        prominence: 70,
        tmValue: 1000,
        feeLabel: '£1m',
        sourceUrl: 'https://example.com',
        player: { name: 'Player', age: 25, nationality: 'Israel', posName: 'Centre-Back' },
        fromClub: { name: 'From', league: 'La Liga', leagueId: 564 },
        toClub: { name: 'To', league: 'Premier League', leagueId: 8 },
        primarySource: { name: 'Reporter', handle: '@reporter', cred: 90, type: 'Journalist' },
      },
    ]);

    expect(await getLiveRumours()).toEqual([
      {
        id: 'player-to-club',
        status: 'rumour',
        type: 'Transfer',
        probability: 60,
        confidence: 'high',
        probabilityBand: 'LIKELY',
        reportedAt: '2025-01-01T10:00:00Z',
        daysAgo: 1,
        summary: 'A summary',
        gateSummary: 'Talks',
        playerName: 'Player',
        playerAge: 25,
        playerNationality: 'Israel',
        playerPosition: 'Centre-Back',
        prominence: 70,
        marketValueEur: 1000,
        feeLabel: '£1m',
        fromClub: { name: 'From', league: 'La Liga', leagueId: 564 },
        toClub: { name: 'To', league: 'Premier League', leagueId: 8 },
        primarySource: { name: 'Reporter', handle: '@reporter', cred: 90, type: 'Journalist' },
        sourceUrl: 'https://example.com',
      },
    ]);
  });

  it('should fall back to nulls and zeros when the nested data is missing', async () => {
    mockRows([
      {
        id: 'a',
        status: 'rumour',
        probability: null,
        confidence: null,
        reported_at: '2025-01-01T10:00:00Z',
        days_ago: null,
        player: null,
        fromClub: null,
        toClub: null,
        primarySource: null,
        prominence: null,
      },
    ]);

    const [rumour] = await getLiveRumours();

    expect(rumour).toMatchObject({ probability: 0, prominence: 0, playerName: null, fromClub: null, toClub: null, primarySource: null });
  });

  it('should only ask for rumours after the given timestamp', async () => {
    const fetchMock = mockRows([]);

    await getLiveRumours({ sinceIso: '2025-01-01T10:00:00Z' });

    const { searchParams } = new URL(fetchMock.mock.calls[0][0]);
    expect(Object.fromEntries(searchParams)).toMatchObject({ is_live: 'eq.true', reported_at: 'gt.2025-01-01T10:00:00Z' });
  });

  it('should keep fetching until a page is not full', async () => {
    const toRows = (length: number) => Array.from({ length }, (_, index) => ({ id: `rumour-${index}` }));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(toRows(1000))))
      .mockResolvedValueOnce(new Response(JSON.stringify(toRows(3))));
    vi.stubGlobal('fetch', fetchMock);

    expect(await getLiveRumours()).toHaveLength(1003);
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).searchParams.get('offset'))).toEqual(['0', '1000']);
  });

  it('should throw on HTTP errors', async () => {
    mockRows({ message: 'bad key' }, 401);

    await expect(getLiveRumours()).rejects.toThrow('401');
  });
});
