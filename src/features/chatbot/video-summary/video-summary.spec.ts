import type { Bot } from 'grammy';
import { getResponse } from '@services/openai';
import { sendRichMessage } from '@services/telegram';
import { getVideoDetails } from '@services/tiktok';
import { getTranscriptText } from '@services/youtube';
import type { ToolResult } from '../types';
import { sendVideoSummaries } from './video-summary';

vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));
vi.mock('@services/telegram', () => ({ sendRichMessage: vi.fn() }));
vi.mock('@services/tiktok', () => ({ getVideoDetails: vi.fn() }));
vi.mock('@services/youtube', () => ({ getTranscriptText: vi.fn() }));

const YOUTUBE = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const TIKTOK = 'https://vt.tiktok.com/ZSgUAqY7h/';

describe('sendVideoSummaries()', () => {
  const bot = {} as Bot;
  const recordProactiveMessage = vi.fn();
  const result = (videoUrl: string): ToolResult => ({ toolName: 'summarize_video', data: { videoUrl, request: 'summarize' } });
  const send = (...toolResults: ToolResult[]) => sendVideoSummaries(bot, { recordProactiveMessage }, { chatId: 1, messageId: 2, toolResults });
  const sentTexts = () => vi.mocked(sendRichMessage).mock.calls.map(([, , text]) => text);
  const mockTikTok = (details: { readonly description: string | null; readonly transcript: string | null }) =>
    vi.mocked(getVideoDetails).mockResolvedValue(details as Awaited<ReturnType<typeof getVideoDetails>>);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getTranscriptText).mockResolvedValue('hello');
    vi.mocked(getResponse).mockResolvedValue({ id: 'r', result: { summary: 'The point' } });
  });

  it('should reply to the original message and remember the summary as untrusted', async () => {
    await send(result(YOUTUBE));

    const text = `🎬 The point\n\n${YOUTUBE}`;
    expect(sendRichMessage).toHaveBeenCalledExactlyOnceWith(bot, 1, text, { reply_parameters: { message_id: 2, allow_sending_without_reply: true } });
    expect(recordProactiveMessage).toHaveBeenCalledExactlyOnceWith(1, text, 'video-summary', { untrusted: true });
  });

  it('should ignore other tools and rejected links, and summarize a repeated video once', async () => {
    await send({ toolName: 'weather', data: { videoUrl: YOUTUBE } }, { toolName: 'summarize_video', data: { error: 'Not started' } }, result(YOUTUBE), result(YOUTUBE));

    expect(sendRichMessage).toHaveBeenCalledTimes(1);
  });

  it('should tell the user about a failure, and still send the other summary', async () => {
    vi.mocked(getTranscriptText).mockRejectedValue(new Error('down'));
    mockTikTok({ description: 'A cat', transcript: 'meow' });

    await send(result(YOUTUBE), result(TIKTOK));

    expect(sentTexts().sort()).toEqual([`I couldn't summarize this video. Please try again later.\n\n${YOUTUBE}`, `🎬 The point\n\n${TIKTOK}`].sort());
  });

  it('should send the TikTok caption, not a made-up summary, when there is no transcript', async () => {
    mockTikTok({ description: 'A cat', transcript: null });

    await send(result(TIKTOK));

    expect(getResponse).not.toHaveBeenCalled();
    expect(sentTexts()[0]).toContain('Its caption says:\n\nA cat');
  });

  it('should say when only the first part of a long video is covered', async () => {
    vi.mocked(getTranscriptText).mockResolvedValue('a'.repeat(200_001));

    await send(result(YOUTUBE));

    expect(sentTexts()[0]).toContain('only its first part');
  });

  it('should never throw, since nothing waits for it', async () => {
    vi.mocked(sendRichMessage).mockRejectedValue(new Error('telegram down'));

    await expect(send(result(YOUTUBE))).resolves.toBeUndefined();
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });
});
