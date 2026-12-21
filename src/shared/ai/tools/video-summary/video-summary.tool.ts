import { tool } from '@langchain/core/tools';
import { z } from 'zod';

const YOUTUBE_ID = /^[\w-]{11}$/;
const YOUTUBE_VIDEO_PATH = /^\/(?:shorts|live|embed)\/[\w-]{11}(?:\/|$)/;
const TIKTOK_VIDEO_PATH = /^\/(?:@[^/]+\/(?:video|photo)\/\d+|t\/\w+)/;

const schema = z.object({
  video: z.string().describe('The video to summarize: a YouTube link or video ID, or a TikTok video link (short links work too)'),
  request: z
    .string()
    .describe(
      'What the user asked for, in their own words and language, including any language, length or focus they want (e.g., "תסכם לי את הסרטון"). If they sent only a link, write "summarize this video" in the language they usually write in',
    ),
});

function isVideoLink({ hostname, pathname, searchParams }: URL): boolean {
  const host = hostname.replace(/^(?:www|m|music)\./, '');
  if (host === 'youtu.be') return YOUTUBE_ID.test(pathname.slice(1));
  if (host === 'youtube.com') return (pathname === '/watch' && YOUTUBE_ID.test(searchParams.get('v') ?? '')) || YOUTUBE_VIDEO_PATH.test(pathname);
  if (host === 'vt.tiktok.com' || host === 'vm.tiktok.com') return pathname.length > 1;
  return host === 'tiktok.com' && TIKTOK_VIDEO_PATH.test(pathname);
}

function getVideoUrl(video: string): string | null {
  if (YOUTUBE_ID.test(video)) return `https://www.youtube.com/watch?v=${video}`;
  const url = URL.parse(/^https?:\/\//i.test(video) ? video : `https://${video}`);
  return url && isVideoLink(url) ? url.toString() : null;
}

// Only checks the link. The chatbot starts the summary after the reply is sent (see queueVideoSummaries).
async function runner({ video, request }: z.infer<typeof schema>) {
  const videoUrl = getVideoUrl(video.trim());
  if (!videoUrl) {
    return { error: 'Not started: this is not a link to a YouTube or TikTok video. Ask the user for the link of the video itself' };
  }
  return { videoUrl, request, note: 'The summary starts right after your reply, and is sent to the user as a separate message when it is ready' };
}

export const videoSummaryTool = tool(runner, {
  name: 'summarize_video',
  description:
    'Summarize a YouTube or TikTok video in the background. Use it whenever the user asks to summarize a video or wants its main points (e.g. "summarize this", "what is this video about?", "תסכם"), and when a message is only a YouTube or TikTok video link. For "what does [channel] say in the latest video", find the video with the social tool\'s "latest_posts" first. The summary arrives later as its own message, so after calling this, only tell the user in one short sentence that you are on it. Never write a summary yourself, and don\'t call this twice for the same video. For a specific question about a video, use the social tool\'s "video_transcript" instead.',
  schema,
});
