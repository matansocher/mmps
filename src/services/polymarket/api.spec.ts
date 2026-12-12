import { getEventOutcomes, getMarketById } from './api';

function market(overrides: Record<string, unknown>) {
  return {
    id: '1',
    slug: 'slug',
    question: 'question',
    outcomePrices: '["0.5", "0.5"]',
    active: true,
    closed: false,
    ...overrides,
  };
}

function mockEventResponse(markets: Record<string, unknown>[] | undefined) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: '10', title: 'EPL: 2027 Champion', slug: 'epl-2027-champion', negRisk: true, active: true, closed: false, volume24hr: 100, markets }),
    }),
  );
}

describe('getEventOutcomes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should exclude inactive placeholder markets', async () => {
    mockEventResponse([
      market({ groupItemTitle: 'Arsenal', outcomePrices: '["0.525", "0.475"]', slug: 'arsenal' }),
      market({ groupItemTitle: 'Liverpool', outcomePrices: '["0.105", "0.895"]', slug: 'liverpool' }),
      market({ groupItemTitle: 'Team A', active: false, slug: 'team-a' }),
      market({ groupItemTitle: 'Other', active: false, slug: 'other' }),
    ]);

    const event = await getEventOutcomes('epl-2027-champion');

    expect(event.outcomes.map(({ outcome }) => outcome)).toEqual(['Arsenal', 'Liverpool']);
  });

  it('should exclude closed markets', async () => {
    mockEventResponse([
      market({ groupItemTitle: 'Arsenal', outcomePrices: '["0.525", "0.475"]', slug: 'arsenal' }),
      market({ groupItemTitle: 'Leeds United', closed: true, outcomePrices: '["0.001", "0.999"]', slug: 'leeds' }),
    ]);

    const event = await getEventOutcomes('epl-2027-champion');

    expect(event.outcomes.map(({ outcome }) => outcome)).toEqual(['Arsenal']);
  });

  it('should sort outcomes by probability descending', async () => {
    mockEventResponse([
      market({ groupItemTitle: 'Chelsea', outcomePrices: '["0.095", "0.905"]', slug: 'chelsea' }),
      market({ groupItemTitle: 'Arsenal', outcomePrices: '["0.525", "0.475"]', slug: 'arsenal' }),
      market({ groupItemTitle: 'Manchester City', outcomePrices: '["0.195", "0.805"]', slug: 'man-city' }),
    ]);

    const event = await getEventOutcomes('epl-2027-champion');

    expect(event.outcomes.map(({ outcome }) => outcome)).toEqual(['Arsenal', 'Manchester City', 'Chelsea']);
  });

  it('should return no outcomes when every market is closed', async () => {
    mockEventResponse([market({ closed: true })]);

    expect((await getEventOutcomes('epl-2027-champion')).outcomes).toEqual([]);
  });

  // An event without outcomes, or a closed flag, makes the weekly update delete the subscription
  test.each([
    { name: 'markets are missing', markets: undefined, message: 'the markets are missing' },
    { name: 'open markets have no prices', markets: [market({ outcomePrices: undefined })], message: 'no outcomes with prices' },
    { name: 'there are no markets', markets: [], message: 'no outcomes with prices' },
    { name: 'only placeholder markets are left', markets: [market({ active: false }), market({ closed: true })], message: 'no outcomes with prices' },
  ])('should throw instead of returning no outcomes when $name', async ({ markets, message }) => {
    mockEventResponse(markets);

    await expect(getEventOutcomes('epl-2027-champion')).rejects.toThrow(message);
  });
});

describe('getMarketById', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should throw instead of reporting a market without a closed flag as an open one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')));

    await expect(getMarketById('1')).rejects.toThrow('closed flag is missing');
  });
});
