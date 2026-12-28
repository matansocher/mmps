import { promises as fs } from 'fs';
import type { Bot } from 'grammy';
import { Logger } from '@core/utils';
import { downloadFile } from './download-file';

const bot = { token: 'token', api: { getFile: async () => ({ file_path: 'voice/file_1.oga' }) } } as unknown as Bot;

describe('downloadFile()', () => {
  const fetchMock = vi.fn();
  const networkError = () => new TypeError('fetch failed', { cause: Object.assign(new Error('reset'), { code: 'ECONNRESET' }) });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchMock.mockReset());
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.spyOn(fs, 'writeFile').mockResolvedValue();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test.each([
    { name: 'a network failure', failure: () => Promise.reject(networkError()) },
    { name: 'a 502', failure: async () => new Response('', { status: 502 }) },
  ])('should retry after $name and save the file', async ({ failure }) => {
    fetchMock.mockImplementationOnce(failure).mockResolvedValueOnce(new Response('audio'));

    const promise = downloadFile(bot, 'voice', '/tmp');
    await vi.runAllTimersAsync();

    expect(await promise).toEqual('/tmp/file_1.oga');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fs.writeFile).toHaveBeenCalledExactlyOnceWith('/tmp/file_1.oga', Buffer.from('audio'));
  });

  it('should give up after one retry', async () => {
    fetchMock.mockImplementation(() => Promise.reject(networkError()));

    const assertion = expect(downloadFile(bot, 'voice', '/tmp')).rejects.toThrow('fetch failed');
    await vi.runAllTimersAsync();

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('should not retry a 404', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 404 }));

    await expect(downloadFile(bot, 'voice', '/tmp')).rejects.toThrow('Failed to download file voice: 404');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
