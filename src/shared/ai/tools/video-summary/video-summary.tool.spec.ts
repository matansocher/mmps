import { videoSummaryTool } from './video-summary.tool';

describe('videoSummaryTool', () => {
  test.each([
    { video: 'dQw4w9WgXcQ', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    { video: 'https://youtu.be/dQw4w9WgXcQ?si=abc', videoUrl: 'https://youtu.be/dQw4w9WgXcQ?si=abc' },
    { video: 'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', videoUrl: 'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10s' },
    { video: 'youtube.com/shorts/dQw4w9WgXcQ', videoUrl: 'https://youtube.com/shorts/dQw4w9WgXcQ' },
    { video: 'https://www.youtube.com/live/dQw4w9WgXcQ', videoUrl: 'https://www.youtube.com/live/dQw4w9WgXcQ' },
    { video: 'https://vt.tiktok.com/ZSgUAqY7h/', videoUrl: 'https://vt.tiktok.com/ZSgUAqY7h/' },
    { video: 'https://www.tiktok.com/@a.b/video/7300000000000000000', videoUrl: 'https://www.tiktok.com/@a.b/video/7300000000000000000' },
    { video: 'https://www.tiktok.com/t/ZT8abc/', videoUrl: 'https://www.tiktok.com/t/ZT8abc/' },
  ])('should accept $video', async ({ video, videoUrl }) => {
    expect(await videoSummaryTool.invoke({ video, request: 'summarize' })).toMatchObject({ videoUrl, request: 'summarize' });
  });

  test.each([
    'https://www.youtube.com/@Fireship',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.tiktok.com/@khaby.lame',
    'https://example.com/a',
    'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
    'not a link',
  ])('should reject %s', async (video) => {
    expect(await videoSummaryTool.invoke({ video, request: 'summarize' })).toEqual({ error: expect.stringContaining('Not started') });
  });
});
