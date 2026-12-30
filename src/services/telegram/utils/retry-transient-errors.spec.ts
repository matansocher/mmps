import { HttpError } from 'grammy';
import { retryTransientErrors } from './retry-transient-errors';

vi.mock('@core/utils', () => ({ sleep: vi.fn().mockResolvedValue(undefined) }));

const OK = { ok: true, result: { message_id: 1 } };

function callTransformer(prev: (...args: any[]) => Promise<any>, method = 'sendMessage') {
  return retryTransientErrors(prev as any, method as any, { chat_id: 1, text: 'hi' } as any);
}

describe('retryTransientErrors()', () => {
  test('should retry a network failure and return the eventual response', async () => {
    const prev = vi
      .fn()
      .mockRejectedValueOnce(new HttpError('Network request failed', new Error('ECONNRESET')))
      .mockResolvedValueOnce(OK);
    expect(await callTransformer(prev)).toEqual(OK);
    expect(prev).toHaveBeenCalledTimes(2);
  });

  test.each([429, 500, 502])('should retry a %s response', async (error_code) => {
    const prev = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error_code, description: 'x', parameters: { retry_after: 1 } })
      .mockResolvedValueOnce(OK);
    expect(await callTransformer(prev)).toEqual(OK);
    expect(prev).toHaveBeenCalledTimes(2);
  });

  test.each([400, 403])('should not retry a %s response', async (error_code) => {
    const response = { ok: false, error_code, description: 'Forbidden: bot was blocked by the user' };
    const prev = vi.fn().mockResolvedValue(response);
    expect(await callTransformer(prev)).toEqual(response);
    expect(prev).toHaveBeenCalledTimes(1);
  });

  test('should not retry non-network errors', async () => {
    const prev = vi.fn().mockRejectedValue(new Error('boom'));
    await expect(callTransformer(prev)).rejects.toThrow('boom');
    expect(prev).toHaveBeenCalledTimes(1);
  });

  test('should give up after 2 retries', async () => {
    const prev = vi.fn().mockRejectedValue(new HttpError('Network request failed', new Error('ECONNRESET')));
    await expect(callTransformer(prev)).rejects.toBeInstanceOf(HttpError);
    expect(prev).toHaveBeenCalledTimes(3);
  });

  test.each(['getUpdates', 'sendRichMessageDraft'])('should not retry %s', async (method) => {
    const prev = vi.fn().mockRejectedValue(new HttpError('Network request failed', new Error('ECONNRESET')));
    await expect(callTransformer(prev, method)).rejects.toBeInstanceOf(HttpError);
    expect(prev).toHaveBeenCalledTimes(1);
  });
});
