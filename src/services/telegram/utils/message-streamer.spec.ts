import { GrammyError } from 'grammy';
import { MessageStreamer, type MessageStreamerApi } from './message-streamer';

const CHAT_ID = 42;

describe('MessageStreamer', () => {
  const sendRichMessageDraft = vi.fn();
  const sentTexts = () => sendRichMessageDraft.mock.calls.map(([, , { markdown }]) => markdown);
  let streamer: MessageStreamer;

  beforeEach(() => {
    vi.useFakeTimers();
    sendRichMessageDraft.mockReset().mockResolvedValue(true);
    streamer = new MessageStreamer({ sendRichMessageDraft } as unknown as MessageStreamerApi, CHAT_ID, { updateIntervalMs: 1000 });
  });

  afterEach(() => vi.useRealTimers());

  test('should send the first text right away and then only the latest one per interval', async () => {
    streamer.update('a');
    await vi.advanceTimersByTimeAsync(0);
    streamer.update('ab');
    streamer.update('abc');
    await vi.advanceTimersByTimeAsync(999);
    expect(sentTexts()).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(1);
    expect(sentTexts()).toEqual(['a', 'abc']);
  });

  test('should keep one draft id, so Telegram animates the changes', async () => {
    streamer.update('a');
    await vi.runAllTimersAsync();
    streamer.update('ab');
    await vi.runAllTimersAsync();
    const [first, second] = sendRichMessageDraft.mock.calls;
    expect(first[1]).toBeGreaterThan(0);
    expect(second[1]).toEqual(first[1]);
  });

  test('should send one draft at a time', async () => {
    const pending: { resolve?: (value: boolean) => void } = {};
    sendRichMessageDraft.mockReturnValueOnce(new Promise((resolve) => (pending.resolve = resolve)));
    streamer.update('a');
    await vi.advanceTimersByTimeAsync(0);
    streamer.update('ab');
    await vi.advanceTimersByTimeAsync(5000);
    expect(sentTexts()).toEqual(['a']);
    pending.resolve?.(true);
    await vi.runAllTimersAsync();
    expect(sentTexts()).toEqual(['a', 'ab']);
  });

  test('should skip a draft that fails and send the next one', async () => {
    sendRichMessageDraft.mockRejectedValueOnce(new Error('bad markdown'));
    streamer.update('**a');
    await vi.runAllTimersAsync();
    streamer.update('**a**');
    await vi.runAllTimersAsync();
    expect(sentTexts()).toEqual(['**a', '**a**']);
  });

  test('should wait as long as Telegram asks when rate limited', async () => {
    sendRichMessageDraft.mockRejectedValueOnce(new GrammyError('x', { ok: false, error_code: 429, description: 'slow down', parameters: { retry_after: 5 } }, 'sendRichMessageDraft', {}));
    streamer.update('a');
    await vi.advanceTimersByTimeAsync(0);
    streamer.update('ab');
    await vi.advanceTimersByTimeAsync(4999);
    expect(sentTexts()).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(1);
    expect(sentTexts()).toEqual(['a', 'ab']);
  });

  test('should not send a canceled update', async () => {
    streamer.update('a');
    streamer.cancelPending();
    await vi.runAllTimersAsync();
    expect(sendRichMessageDraft).not.toHaveBeenCalled();
  });

  test('should send nothing after stop', async () => {
    streamer.update('a');
    await streamer.stop();
    streamer.update('ab');
    await vi.runAllTimersAsync();
    expect(sendRichMessageDraft).not.toHaveBeenCalled();
  });

  test('should abort a stuck draft on stop instead of holding back the reply', async () => {
    sendRichMessageDraft.mockReturnValue(new Promise(() => {}));
    streamer.update('a');
    await vi.advanceTimersByTimeAsync(0);
    const stopping = streamer.stop();
    await vi.advanceTimersByTimeAsync(1000);
    await stopping;
    expect(sendRichMessageDraft.mock.calls[0][4].aborted).toEqual(true);
  });
});
