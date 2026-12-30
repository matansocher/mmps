import { STANDINGS_2026 } from '@shared/nba/playoffs-2026.fixture';
import { buildNbaStandingsImage, selectNbaStandings } from './nba-standings';

const { East, West } = STANDINGS_2026;

describe('selectNbaStandings()', () => {
  it('should merge separate calls for each conference and keep the team asked about', () => {
    const results = [
      { toolName: 'nba', data: { standings: { West }, team: West[3] } },
      { toolName: 'nba', data: { standings: { East } } },
    ];
    expect(selectNbaStandings(results)).toEqual({ standings: { East, West }, team: West[3] });
  });

  test.each([{ data: { date: '2026-12-30', games: [] } }, { data: { bracket: {}, playIn: [], team: 'LAL' } }, { data: 'No NBA standings are available right now.' }, { data: null }])(
    'should return null without standings',
    ({ data }) => {
      expect(selectNbaStandings([{ toolName: 'nba', data }])).toEqual(null);
    },
  );
});

describe('buildNbaStandingsImage()', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should skip the image when the tables are empty', async () => {
    expect(await buildNbaStandingsImage([{ toolName: 'nba', data: { standings: { East: [], West: [] } } }], 'reply')).toEqual(null);
  });

  test.each([
    { name: 'both conferences', standings: STANDINGS_2026, reply: 'Detroit leads the East' },
    { name: 'one conference in Hebrew', standings: { West }, reply: 'אוקלהומה מובילה' },
  ])('should render a PNG for $name even when the logos fail to load', async ({ standings, reply }) => {
    const image = await buildNbaStandingsImage([{ toolName: 'nba', data: { standings } }], reply);
    expect(image?.subarray(1, 4).toString()).toEqual('PNG');
  });
});
