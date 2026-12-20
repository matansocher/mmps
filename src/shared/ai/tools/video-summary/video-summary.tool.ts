import type { RunnableConfig } from '@langchain/core/runnables';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { MY_USER_ID } from '@core/config';
import { enqueueJob } from '@core/queue';
import { videoSummaryJob } from '@shared/jobs';

const SUPPORTED_HOST = /^(?:[\w-]+\.)*(?:youtube\.com|youtu\.be|tiktok\.com)$/i;
const YOUTUBE_ID = /^[\w-]{11}$/;

const schema = z.object({
  video: z.string().describe('The video to summarize: a YouTube link or video ID, or a TikTok video link (short links work too)'),
  request: z.string().describe('What the user asked for, in their own words and language, including any language, length or focus they want (e.g., "תסכם לי את הסרטון", "summarize it in 3 bullets")'),
});

function getVideoUrl(video: string): string | null {
  if (YOUTUBE_ID.test(video)) return `https://www.youtube.com/watch?v=${video}`;
  const url = URL.parse(/^https?:\/\//i.test(video) ? video : `https://${video}`);
  return url && SUPPORTED_HOST.test(url.hostname) ? url.toString() : null;
}

async function runner({ video, request }: z.infer<typeof schema>, config?: RunnableConfig) {
  const videoUrl = getVideoUrl(video.trim());
  if (!videoUrl) {
    return 'Not started: only YouTube and TikTok video links can be summarized';
  }
  await enqueueJob(videoSummaryJob, { chatId: MY_USER_ID, messageId: config?.configurable?.message_id, videoUrl, request });
  return 'Started in the background. The summary is sent to the user automatically as a separate message when it is ready';
}

export const videoSummaryTool = tool(runner, {
  name: 'summarize_video',
  description:
    'Summarize a YouTube or TikTok video in the background. Use it whenever the user asks to summarize a video or wants its main points (e.g. "summarize this", "what is this video about?", "תסכם"). For "what does [channel] say in the latest video", find the video with the social tool\'s "latest_posts" first. The summary arrives later as its own message, so after calling this, only tell the user in one short sentence that you are on it. Never write a summary yourself, never wait for it, and don\'t call this twice for the same request. For a specific question about a video, use the social tool\'s "video_transcript" instead.',
  schema,
});
