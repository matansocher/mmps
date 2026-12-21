import type { Bot } from 'grammy';
import { JobWorker } from '@core/queue';
import { exerciseReminderJob, reminderDueJob } from '@shared/jobs';
import type { ChatbotService } from '../chatbot.service';
import { sendDueReminders, sendExerciseReminder } from '../schedulers';

export function createChatbotJobWorker(bot: Bot, chatbotService: ChatbotService): JobWorker {
  return new JobWorker().register(exerciseReminderJob, { run: () => sendExerciseReminder(bot, chatbotService) }).register(reminderDueJob, { run: () => sendDueReminders(bot, chatbotService) });
}
