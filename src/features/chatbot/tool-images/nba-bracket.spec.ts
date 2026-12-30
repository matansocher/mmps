import { buildNbaBracket } from '@shared/nba';
import { PLAYOFFS_2026, STANDINGS_2026, toScoresGames } from '@shared/nba/playoffs-2026.fixture';
import { buildNbaBracketImage, selectNbaBracket } from './nba-bracket';

const bracket = buildNbaBracket(toScoresGames(PLAYOFFS_2026), STANDINGS_2026, 2026);

describe('selectNbaBracket()', () => {
  it('should return the latest result that has a bracket', () => {
    const results = [
      { toolName: 'nba', data: { bracket, playIn: [], team: 'LAL' } },
      { toolName: 'nba', data: { team: 'Los Angeles Lakers', lastResults: [] } },
    ];
    expect(selectNbaBracket(results)).toEqual(results[0].data);
  });

  test.each([{ data: { standings: STANDINGS_2026 } }, { data: 'The 2027 NBA playoffs have no games yet.' }, { data: null }])('should return null without a bracket', ({ data }) => {
    expect(selectNbaBracket([{ toolName: 'nba', data }])).toEqual(null);
  });
});

describe('buildNbaBracketImage()', () => {
  it('should skip the image when there is no bracket', async () => {
    expect(await buildNbaBracketImage([{ toolName: 'nba', data: { standings: STANDINGS_2026 } }], 'reply')).toEqual(null);
  });

  it('should render a PNG even when the logos fail to load', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const image = await buildNbaBracketImage([{ toolName: 'nba', data: { bracket, playIn: [], team: 'LAL' } }], 'The Lakers are out');
    vi.unstubAllGlobals();
    expect(image?.subarray(1, 4).toString()).toEqual('PNG');
  });
});
