import { getUserVideosBySecUid } from './api';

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
