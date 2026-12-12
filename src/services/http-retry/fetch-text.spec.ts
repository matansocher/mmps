import { Logger } from '@core/utils';
import { isTransientToolError } from '@features/chatbot/agent/tool-retry';
import { fetchText } from './fetch-text';

const OPTIONS = { label: '/posts', timeoutMs: 15_000 };

describe('fetchText()', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchMock.mockReset());
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test.each([
    { name: 'a 503', failure: async () => new Response('down', { status: 503 }) },
    { name: 'a 429', failure: async () => new Response('slow down', { status: 429 }) },
    { name: 'a timeout', failure: () => Promise.reject(new DOMException('timed out', 'TimeoutError')) },
    { name: 'an empty 200 body', failure: async () => new Response('') },
  ])('should retry after $name', async ({ failure }) => {
    fetchMock.mockImplementationOnce(failure).mockResolvedValueOnce(new Response('ok'));

    const promise = fetchText('https://example.com', { ...OPTIONS, retryEmptyBody: true });
    await vi.runAllTimersAsync();

    expect((await promise).body).toEqual('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('should return an empty body as is unless asked to retry it', async () => {
    fetchMock.mockResolvedValue(new Response(''));

    expect((await fetchText('https://example.com', OPTIONS)).body).toEqual('');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('should not retry other statuses', async () => {
    fetchMock.mockResolvedValue(new Response('no such user', { status: 404 }));

    await expect(fetchText('https://example.com', OPTIONS)).rejects.toThrow('/posts failed: HTTP 404 - no such user');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('should fail after 3 attempts with an error the tool-retry middleware does not retry again', async () => {
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));

    const failure = fetchText('https://example.com', OPTIONS).catch((err: unknown) => err);
    await vi.runAllTimersAsync();
    const error = await failure;

    expect(error).toEqual(new Error('/posts failed: timed out'));
    expect(isTransientToolError(error)).toEqual(false);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
