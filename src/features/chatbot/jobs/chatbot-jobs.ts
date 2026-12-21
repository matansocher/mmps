import type { Bot } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { JobWorker } from '@core/queue';
import { exerciseReminderJob, reminderDueJob, videoSummaryJob, whatsAppTranscriptionReplyJob } from '@shared/jobs';
import type { ChatbotService } from '../chatbot.service';
import { exerciseReminder, sendDueReminders } from '../schedulers';
import { createVideoSummaryHandler } from '../video-summary';
import { createTranscriptionReplyHandler } from '../whatsapp/voice-notes';

export function createChatbotJobWorker(bot: Bot, chatbotService: ChatbotService): JobWorker {
  return (
    new JobWorker()
      // Never retried: a retry would run the whole agent turn again and add it to the chat history. Failures are logged.
      .register(exerciseReminderJob, { run: () => exerciseReminder(bot, chatbotService) })
      .register(reminderDueJob, { run: () => sendDueReminders(bot, chatbotService) })
      .register(videoSummaryJob, createVideoSummaryHandler(bot, chatbotService))
      .register(
        whatsAppTranscriptionReplyJob,
        createTranscriptionReplyHandler(async (text) => {
          await bot.api.sendMessage(MY_USER_ID, text);
        }),
      )
  );
}
