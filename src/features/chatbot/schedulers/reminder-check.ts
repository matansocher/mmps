import type { Bot } from 'grammy';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { getDueReminders, markReminderNotified, reactivateSnoozedReminders, type Reminder } from '@shared/reminders';
import type { ChatbotService } from '../chatbot.service';
import { suggestReminderMessage } from '../whatsapp-suggestions';
import { buildReminderKeyboard } from './reminder-actions';

const logger = new Logger('chatbot:scheduler:reminder-check');

export async function reminderCheck(bot: Bot, chatbotService: ChatbotService): Promise<void> {
  try {
    await reactivateSnoozedReminders();

    const dueReminders = await getDueReminders();

    if (dueReminders.length === 0) {
      return;
    }

    logger.log(`Found ${dueReminders.length} due reminder(s) to send`);

    const sentReminders: Reminder[] = [];
    for (const reminder of dueReminders) {
      try {
        const message = `🔔 *Reminder*\n${reminder.message}\n_Due: ${reminder.dueDate.toLocaleString('en-US', {
          timeZone: DEFAULT_TIMEZONE,
          dateStyle: 'full',
          timeStyle: 'short',
        })}_`;

        await bot.api.sendMessage(reminder.chatId, message, { parse_mode: 'Markdown', reply_markup: buildReminderKeyboard(reminder._id.toString()) });

        await markReminderNotified(reminder._id, reminder.chatId);
        await chatbotService.recordProactiveMessage(reminder.chatId, message, 'reminder');

        sentReminders.push(reminder);

        logger.log(`Sent reminder ${reminder._id.toString()} to chat ${reminder.chatId}`);
      } catch (err) {
        logger.error(`Failed to send reminder ${reminder._id.toString()} to chat ${reminder.chatId}: ${getErrorMessage(err)}`);
      }
    }

    logger.log(`Successfully processed ${dueReminders.length} reminder(s)`);

    // After every reminder is out, so a slow suggestion never delays one.
    for (const reminder of sentReminders) await suggestReminderMessage(bot, chatbotService, reminder);
  } catch (err) {
    logger.error(`Failed to check reminders: ${getErrorMessage(err)}`);
  }
}
