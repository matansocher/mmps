import type { Bot } from 'grammy';
import { JobWorker } from '@core/queue';
import { exerciseReminderJob, reminderDueJob, videoSummaryJob } from '@shared/jobs';
import type { ChatbotService } from '../chatbot.service';
import { sendDueReminders, sendExerciseReminder } from '../schedulers';
import { createVideoSummaryHandler } from '../video-summary';

export function createChatbotJobWorker(bot: Bot, chatbotService: ChatbotService): JobWorker {
  return new JobWorker()
    .register(exerciseReminderJob, { run: () => sendExerciseReminder(bot, chatbotService) })
    .register(reminderDueJob, { run: () => sendDueReminders(bot, chatbotService) })
    .register(videoSummaryJob, createVideoSummaryHandler(bot, chatbotService));
}
