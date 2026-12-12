import axios from 'axios';
import { searchMeme } from './tenor';

vi.mock('axios');

describe('searchMeme()', () => {
  it('should pick from the results that came back, even when there are fewer than requested', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    vi.mocked(axios.get).mockResolvedValue({ data: { results: [{ media: [{ gif: { url: 'https://example.com/1.gif' } }] }, { media: [{ gif: { url: 'https://example.com/2.gif' } }] }] } });

    expect(await searchMeme('cat')).toEqual('https://example.com/2.gif');
    vi.restoreAllMocks();
  });

  test.each([{ data: { results: [] } }, { data: { error: 'gone' } }])('should return null for $data', async ({ data }) => {
    vi.mocked(axios.get).mockResolvedValue({ data });

    expect(await searchMeme('cat')).toEqual(null);
  });
});
