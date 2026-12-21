import type { Bot } from 'grammy';
import { enqueueJob } from '@core/queue';
import type { Job } from '@core/queue';
import { getResponse } from '@services/openai';
import { sendRichMessage } from '@services/telegram';
import { getVideoDetails } from '@services/tiktok';
import { getTranscriptText } from '@services/youtube';
import { videoSummaryJob } from '@shared/jobs';
import type { ToolResult } from '../types';
import { createVideoSummaryHandler, queueVideoSummaries } from './video-summary';

vi.mock('@core/queue', () => ({ enqueueJob: vi.fn() }));
vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));
vi.mock('@services/telegram', () => ({ sendRichMessage: vi.fn() }));
vi.mock('@services/tiktok', () => ({ getVideoDetails: vi.fn() }));
vi.mock('@services/youtube', () => ({ getTranscriptText: vi.fn() }));

const YOUTUBE = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const TIKTOK = 'https://vt.tiktok.com/ZSgUAqY7h/';

describe('queueVideoSummaries()', () => {
  const result = (videoUrl: string): ToolResult => ({ toolName: 'summarize_video', data: { videoUrl, request: 'summarize' } });
  const queue = (...toolResults: ToolResult[]) => queueVideoSummaries({ chatId: 1, messageId: 2, toolResults });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(enqueueJob).mockResolvedValue();
  });

  it('should queue one job per video, keyed to the message', async () => {
    await queue(result(YOUTUBE));

    expect(enqueueJob).toHaveBeenCalledExactlyOnceWith(videoSummaryJob, { chatId: 1, messageId: 2, videoUrl: YOUTUBE, request: 'summarize' }, { dedupeKey: `video-summary:1:2:${YOUTUBE}` });
  });

  it('should ignore other tools and rejected links, and queue a repeated video once', async () => {
    await queue({ toolName: 'weather', data: { videoUrl: YOUTUBE } }, { toolName: 'summarize_video', data: { error: 'Not started' } }, result(YOUTUBE), result(YOUTUBE));

    expect(enqueueJob).toHaveBeenCalledTimes(1);
  });

  it('should never throw, since the reply was already sent', async () => {
    vi.mocked(enqueueJob).mockRejectedValue(new Error('mongo down'));

    await expect(queue(result(YOUTUBE), result(TIKTOK))).resolves.toBeUndefined();
  });
});

describe('createVideoSummaryHandler()', () => {
  const bot = {} as Bot;
  const recordProactiveMessage = vi.fn();
  const handler = createVideoSummaryHandler(bot, { recordProactiveMessage });
  const job = {} as Job;
  const payload = (videoUrl: string) => ({ chatId: 1, messageId: 2, videoUrl, request: 'summarize' });
  const sentTexts = () => vi.mocked(sendRichMessage).mock.calls.map(([, , text]) => text);
  const mockTikTok = (details: { readonly description: string | null; readonly transcript: string | null }) =>
    vi.mocked(getVideoDetails).mockResolvedValue(details as Awaited<ReturnType<typeof getVideoDetails>>);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getTranscriptText).mockResolvedValue('hello');
    vi.mocked(getResponse).mockResolvedValue({ id: 'r', result: { summary: 'The point' } });
  });

  it('should reply to the original message and remember the summary as untrusted', async () => {
    await handler.run(payload(YOUTUBE), job);

    const text = `🎬 The point\n\n${YOUTUBE}`;
    expect(sendRichMessage).toHaveBeenCalledExactlyOnceWith(bot, 1, text, { reply_parameters: { message_id: 2, allow_sending_without_reply: true } });
    expect(recordProactiveMessage).toHaveBeenCalledExactlyOnceWith(1, text, 'video-summary', { untrusted: true });
  });

  test.each([
    { name: 'the transcript lookup', fail: () => vi.mocked(getTranscriptText).mockRejectedValue(new Error('down')) },
    { name: 'the model', fail: () => vi.mocked(getResponse).mockRejectedValue(new Error('down')) },
    { name: 'sending', fail: () => vi.mocked(sendRichMessage).mockRejectedValue(new Error('telegram down')) },
  ])('should fail the attempt when $name fails, so the queue retries it', async ({ fail }) => {
    fail();

    await expect(handler.run(payload(YOUTUBE), job)).rejects.toThrow('down');
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });

  it('should tell the user once no attempts are left', async () => {
    await handler.onDead?.(payload(YOUTUBE), job);

    expect(sentTexts()).toEqual([`I couldn't summarize this video. Please try again later.\n\n${YOUTUBE}`]);
  });

  it('should send the TikTok caption, not a made-up summary, when there is no transcript', async () => {
    mockTikTok({ description: 'A cat', transcript: null });

    await handler.run(payload(TIKTOK), job);

    expect(getResponse).not.toHaveBeenCalled();
    expect(sentTexts()[0]).toContain('Its caption says:\n\nA cat');
  });

  it('should say when only the first part of a long video is covered', async () => {
    vi.mocked(getTranscriptText).mockResolvedValue('a'.repeat(200_001));

    await handler.run(payload(YOUTUBE), job);

    expect(sentTexts()[0]).toContain('only its first part');
  });
});
