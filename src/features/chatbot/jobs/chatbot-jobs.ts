import type { Bot } from 'grammy';
import { JobWorker } from '@core/queue';
import { exerciseReminderJob, telegramMessageJob, videoSummaryJob } from '@shared/jobs';
import type { ChatbotService } from '../chatbot.service';
import { sendExerciseReminder } from '../schedulers';
import { createTelegramMessageHandler } from './telegram-message';
import { videoSummaryHandler } from './video-summary';

export function createChatbotJobWorker(bot: Bot, chatbotService: ChatbotService): JobWorker {
  return new JobWorker()
    .register(exerciseReminderJob, { run: () => sendExerciseReminder(bot, chatbotService) })
    .register(videoSummaryJob, videoSummaryHandler)
    .register(telegramMessageJob, createTelegramMessageHandler(bot, chatbotService));
}
