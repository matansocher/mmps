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

const job = { _id: new ObjectId() } as Job;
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

    expect(enqueueJob).toHaveBeenCalledWith(telegramMessageJob, { chatId: 1, replyToMessageId: 2, text: `🎬 The point\n\n${youtube.videoUrl}`, source: 'video summary' }, dedupe);
  });

  it('should use the description of a TikTok video without a transcript', async () => {
    vi.mocked(getVideoDetails).mockResolvedValue({ description: 'A cat', transcript: null } as Awaited<ReturnType<typeof getVideoDetails>>);

    await videoSummaryHandler.run({ ...youtube, videoUrl: 'https://vt.tiktok.com/ZSgUAqY7h/' }, job);

    expect(vi.mocked(getResponse).mock.calls[0][0].input).toEqual(JSON.stringify({ request: 'summarize', transcript: 'A cat' }));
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
