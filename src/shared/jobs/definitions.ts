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

// Runs a chat message again after its turn failed and the user asked to try later.
export const chatRetryJob = defineJob({
  type: 'chat-retry',
  schema: z.object({
    chatId: z.number(),
    messageId: z.number(), // the message the turn answers
    prompt: z.string(),
  }),
  maxAttempts: 1,
});

// Sends every reminder that is due when it runs. Queued for each reminder's due time and snooze end.
export const reminderDueJob = defineJob({
  type: 'reminder-due',
  schema: z.object({}),
});

export const videoSummaryJob = defineJob({
  type: 'video-summary',
  schema: z.object({
    chatId: z.number(),
    messageId: z.number(), // the message the summary replies to
    videoUrl: z.string(),
    request: z.string(),
  }),
});

// Confirms in a WhatsApp chat that transcription was stopped or turned back on there, or already was. Retried longer, since WhatsApp can take a few minutes to reconnect.
export const whatsAppTranscriptionReplyJob = defineJob({
  type: 'whatsapp-transcription-reply',
  schema: z.object({
    chatId: z.string(),
    chatName: z.string(),
    stop: z.boolean(),
    already: z.boolean().optional(), // nothing changed, the chat was already in the requested state
  }),
  maxAttempts: 6,
});
