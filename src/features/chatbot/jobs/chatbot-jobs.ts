import type { Bot } from 'grammy';
import { JobWorker } from '@core/queue';
import { exerciseReminderJob } from '@shared/jobs';
import type { ChatbotService } from '../chatbot.service';
import { sendExerciseReminder } from '../schedulers';

export function createChatbotJobWorker(bot: Bot, chatbotService: ChatbotService): JobWorker {
  return new JobWorker().register(exerciseReminderJob, { run: () => sendExerciseReminder(bot, chatbotService) });
}
