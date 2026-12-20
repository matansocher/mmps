import { ObjectId } from 'mongodb';
import { enqueueJob } from '@core/queue';
import type { Job } from '@core/queue';
import { getResponse } from '@services/openai';
import { getVideoDetails } from '@services/tiktok';
import { getTranscriptText } from '@services/youtube';
import { telegramMessageJob } from '@shared/jobs';
import { videoSummaryHandler } from './video-summary';

vi.mock('@core/queue', () => ({ enqueueJob: vi.fn() }));
vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));
vi.mock('@services/tiktok', () => ({ getVideoDetails: vi.fn() }));
vi.mock('@services/youtube', () => ({ getTranscriptText: vi.fn() }));

const job = { _id: new ObjectId(), attempts: 1, maxAttempts: 3 } as Job;
const youtube = { chatId: 1, messageId: 2, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', request: 'summarize' };
const dedupe = { dedupeKey: `${job._id}:reply` };

describe('videoSummaryHandler', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getResponse).mockResolvedValue({ id: 'r', result: { summary: 'The point' } });
  });

  it('should queue the summary as a reply to the original message', async () => {
    vi.mocked(getTranscriptText).mockResolvedValue('hello');

    await videoSummaryHandler.run(youtube, job);

    expect(enqueueJob).toHaveBeenCalledWith(telegramMessageJob, { chatId: 1, replyToMessageId: 2, text: `🎬 The point\n\n${youtube.videoUrl}`, source: 'video summary', untrusted: true }, dedupe);
  });

  describe('TikTok', () => {
    const tiktok = { ...youtube, videoUrl: 'https://vt.tiktok.com/ZSgUAqY7h/' };
    const mockDetails = (details: { readonly description: string | null; readonly transcript: string | null }) =>
      vi.mocked(getVideoDetails).mockResolvedValue(details as Awaited<ReturnType<typeof getVideoDetails>>);

    it('should summarize the transcript, with the caption as context', async () => {
      mockDetails({ description: 'A cat', transcript: 'meow' });

      await videoSummaryHandler.run(tiktok, job);

      expect(vi.mocked(getResponse).mock.calls[0][0].input).toEqual(JSON.stringify({ request: 'summarize', caption: 'A cat', transcript: 'meow' }));
    });

    it('should send the caption as a caption when there is no transcript', async () => {
      mockDetails({ description: 'A cat', transcript: null });

      await videoSummaryHandler.run(tiktok, job);

      expect(getResponse).not.toHaveBeenCalled();
      expect(enqueueJob).toHaveBeenCalledWith(telegramMessageJob, expect.objectContaining({ text: expect.stringContaining('Its caption says:\n\nA cat') }), dedupe);
    });

    test.each([
      { attempts: 1, requireTranscriptLookup: true },
      { attempts: 3, requireTranscriptLookup: false },
    ])('should fail on a transcript error until the last attempt: attempt $attempts', async ({ attempts, requireTranscriptLookup }) => {
      mockDetails({ description: 'A cat', transcript: null });

      await videoSummaryHandler.run(tiktok, { ...job, attempts });

      expect(getVideoDetails).toHaveBeenCalledWith(tiktok.videoUrl, { requireTranscriptLookup });
    });
  });

  it('should say so without calling the model when there is no transcript', async () => {
    vi.mocked(getTranscriptText).mockResolvedValue('');

    await videoSummaryHandler.run(youtube, job);

    expect(getResponse).not.toHaveBeenCalled();
    expect(enqueueJob).toHaveBeenCalledWith(telegramMessageJob, expect.objectContaining({ text: expect.stringContaining("couldn't find a transcript") }), dedupe);
  });

  it('should tell the user when the job is dead', async () => {
    await videoSummaryHandler.onDead?.(youtube, job);

    expect(enqueueJob).toHaveBeenCalledWith(telegramMessageJob, expect.objectContaining({ replyToMessageId: 2, text: expect.stringContaining("couldn't summarize") }), dedupe);
  });
});
