import { z } from 'zod';
import type { JobDefinition } from '@core/queue';

// Adding a job: define it here, and register its handler in the feature that runs it.
function defineJob<S extends z.ZodTypeAny>(definition: JobDefinition<S>): JobDefinition<S> {
  return definition;
}

export const exerciseReminderJob = defineJob({
  type: 'exercise-reminder',
  schema: z.object({}),
});

export const videoSummaryJob = defineJob({
  type: 'video-summary',
  schema: z.object({
    chatId: z.number(),
    messageId: z.number().optional(), // the message to reply to once the summary is ready
    videoUrl: z.string(),
    request: z.string(),
  }),
});

// Sending is its own job, so a Telegram error never repeats the work that produced the text.
export const telegramMessageJob = defineJob({
  type: 'telegram-message',
  schema: z.object({
    chatId: z.number(),
    replyToMessageId: z.number().optional(),
    text: z.string(),
    source: z.string(), // recorded in the chat's memory, so follow-up questions have context
    untrusted: z.boolean().optional(), // the text is based on third-party content
  }),
  maxAttempts: 20, // about 2.5 hours: the text is ready, so it is worth outlasting a Telegram outage
});
