import { enqueueJob } from '@core/queue';
import { videoSummaryJob } from '@shared/jobs';
import { videoSummaryTool } from './video-summary.tool';

vi.mock('@core/config', () => ({ MY_USER_ID: 1 }));
vi.mock('@core/queue', () => ({ enqueueJob: vi.fn() }));

describe('videoSummaryTool', () => {
  beforeEach(() => {
    vi.mocked(enqueueJob).mockReset();
  });

  test.each([
    { video: 'dQw4w9WgXcQ', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    { video: 'https://youtu.be/dQw4w9WgXcQ', videoUrl: 'https://youtu.be/dQw4w9WgXcQ' },
    { video: 'youtube.com/shorts/dQw4w9WgXcQ', videoUrl: 'https://youtube.com/shorts/dQw4w9WgXcQ' },
    { video: 'https://vt.tiktok.com/ZSgUAqY7h/', videoUrl: 'https://vt.tiktok.com/ZSgUAqY7h/' },
  ])('should queue $video with the message to reply to', async ({ video, videoUrl }) => {
    await videoSummaryTool.invoke({ video, request: 'summarize' }, { configurable: { message_id: 42 } });

    expect(enqueueJob).toHaveBeenCalledWith(videoSummaryJob, { chatId: 1, messageId: 42, videoUrl, request: 'summarize' });
  });

  test.each(['https://example.com/a', 'https://youtube.com.evil.com/watch?v=1', 'https://notyoutube.com/watch?v=1', 'not a link'])('should reject %s', async (video) => {
    const result = await videoSummaryTool.invoke({ video, request: 'summarize' });

    expect(result).toContain('Not started');
    expect(enqueueJob).not.toHaveBeenCalled();
  });
});
