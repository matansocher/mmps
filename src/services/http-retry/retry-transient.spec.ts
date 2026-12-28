import { AxiosError, AxiosHeaders } from 'axios';
import { isTransientError, retryTransient, TransientError } from './retry-transient';

function axiosError(code?: string, status?: number, headers: Record<string, string> = {}): AxiosError {
  const config = { headers: new AxiosHeaders() };
  const response = status ? { status, statusText: '', headers, config, data: {} } : undefined;
  return new AxiosError('boom', code, config, undefined, response);
}

describe('isTransientError()', () => {
  test.each([
    { name: 'axios timeout', error: axiosError('ECONNABORTED'), expected: true },
    { name: 'connection reset', error: axiosError('ECONNRESET'), expected: true },
    { name: '408', error: axiosError(undefined, 408), expected: true },
    { name: '429', error: axiosError(undefined, 429), expected: true },
    { name: '503', error: axiosError(undefined, 503), expected: true },
    { name: 'fetch timeout', error: new DOMException('timed out', 'TimeoutError'), expected: true },
    { name: 'fetch network failure', error: new TypeError('fetch failed', { cause: Object.assign(new Error('reset'), { code: 'ECONNRESET' }) }), expected: true },
    { name: 'TransientError', error: new TransientError('HTTP 503'), expected: true },
    { name: '501', error: axiosError(undefined, 501), expected: false },
    { name: '404', error: axiosError('ERR_BAD_REQUEST', 404), expected: false },
    { name: 'cancellation', error: axiosError('ERR_CANCELED'), expected: false },
    { name: 'abort', error: new DOMException('aborted', 'AbortError'), expected: false },
    { name: 'plain error', error: new Error('bad data'), expected: false },
    { name: 'non-error', error: 'ECONNRESET', expected: false },
  ])('should return $expected for $name', ({ error, expected }) => {
    expect(isTransientError(error)).toEqual(expected);
  });
});

describe('retryTransient()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should back off between attempts and return the first success', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new TransientError('one')).mockRejectedValueOnce(new TransientError('two')).mockResolvedValueOnce('ok');
    const onRetry = vi.fn();

    const promise = retryTransient(fn, { baseDelayMs: 100, onRetry });
    await vi.advanceTimersByTimeAsync(100);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(199);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);

    expect(await promise).toEqual('ok');
    expect(onRetry.mock.calls.map(([, retry, delayMs]) => [retry, delayMs])).toEqual([
      [1, 100],
      [2, 200],
    ]);
  });

  it('should throw the last error after 2 retries', async () => {
    const error = axiosError(undefined, 503);
    const fn = vi.fn().mockRejectedValue(error);

    const assertion = expect(retryTransient(fn)).rejects.toBe(error);
    await vi.runAllTimersAsync();

    await assertion;
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('should stop after maxRetries', async () => {
    const fn = vi.fn().mockRejectedValue(new TransientError('down'));

    const assertion = expect(retryTransient(fn, { maxRetries: 1 })).rejects.toThrow('down');
    await vi.runAllTimersAsync();

    await assertion;
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('should not retry other errors', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('bad data'));

    await expect(retryTransient(fn)).rejects.toThrow('bad data');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test.each([
    { name: 'seconds on an axios error', error: axiosError(undefined, 429, { 'retry-after': '3' }), delayMs: 3000 },
    { name: 'an HTTP date', error: new TransientError('429', 'Thu, 01 Jan 2026 00:00:04 GMT'), delayMs: 4000 },
    { name: 'less than the backoff', error: new TransientError('429', '0'), delayMs: 1000 },
    { name: 'unreadable', error: new TransientError('429', 'soon'), delayMs: 1000 },
  ])('should wait $delayMs ms when Retry-After is $name', async ({ error, delayMs }) => {
    const fn = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce('ok');

    const promise = retryTransient(fn);
    await vi.advanceTimersByTimeAsync(delayMs - 1);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(await promise).toEqual('ok');
  });

  it('should give up when Retry-After is longer than the cap', async () => {
    const fn = vi.fn().mockRejectedValue(new TransientError('429', '60'));

    await expect(retryTransient(fn)).rejects.toThrow('429');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
