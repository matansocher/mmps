import { getUserVideosBySecUid, getVideoDetails } from './api';

function mockResponse(body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body))));
}

describe('getUserVideosBySecUid()', () => {
  beforeEach(() => {
    vi.stubEnv('RAPIDAPI_TIKTOK_KEY', 'test');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const item = { id: '1', desc: 'hello', author: { uniqueId: 'acme' } };

  test.each([
    { name: 'nested under data', body: { data: { itemList: [item], hasMore: true, cursor: '5' } } },
    { name: 'at the top level', body: { itemList: [item], hasMore: true, cursor: '5' } },
  ])('should map posts $name', async ({ body }) => {
    mockResponse(body);

    const result = await getUserVideosBySecUid('sec');

    expect(result).toMatchObject({ hasMore: true, cursor: '5', videos: [{ id: '1', description: 'hello', url: 'https://www.tiktok.com/@acme/video/1' }] });
  });

  test.each([
    { name: 'an empty itemList', body: { data: { itemList: [], hasMore: false } } },
    { name: 'paging fields only', body: { data: { hasMore: false, cursor: '0' } } },
  ])('should return no videos for $name', async ({ body }) => {
    mockResponse(body);

    expect((await getUserVideosBySecUid('sec')).videos).toEqual([]);
  });

  test.each([{ body: {} }, { body: { message: 'quota exceeded' } }, { body: { data: {} } }])('should throw instead of returning no videos for $body', async ({ body }) => {
    mockResponse(body);

    await expect(getUserVideosBySecUid('sec')).rejects.toThrow('unexpected shape');
  });
});

describe('getVideoDetails()', () => {
  beforeEach(() => {
    vi.stubEnv('SUPADATA_API_KEY', 'test');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('tikwm') ? new Response(JSON.stringify({ code: 0, data: { id: '1', title: 'A cat', author: { unique_id: 'acme' } } })) : new Response('busy', { status: 429 }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('should return the caption without a transcript when the lookup fails', async () => {
    expect(await getVideoDetails('https://vt.tiktok.com/a/')).toMatchObject({ description: 'A cat', transcript: null });
  });

  it('should throw when the caller requires the lookup to work', async () => {
    await expect(getVideoDetails('https://vt.tiktok.com/a/', { requireTranscriptLookup: true })).rejects.toThrow('429');
  });
});
