import type { Bot } from 'grammy';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { claimReminderForSending, getDueReminders, markReminderNotified, reactivateSnoozedReminders, releaseReminderClaim, type Reminder } from '@shared/reminders';
import type { ChatbotService } from '../chatbot.service';
import { addOpenChatButtons, closeAnsweredReminders } from '../whatsapp-suggestions';
import { buildReminderKeyboard } from './reminder-actions';

const logger = new Logger('chatbot:scheduler:reminder-check');

// Runs when a reminder's job fires, and every 15 minutes for reminders whose job was never queued.
// Throws when a reminder could not be sent, so the job retries it.
export async function sendDueReminders(bot: Bot, chatbotService: ChatbotService): Promise<void> {
  await closeAnsweredReminders();
  await reactivateSnoozedReminders();

  const dueReminders = await getDueReminders();
  if (dueReminders.length === 0) {
    return;
  }

  const sentReminders: { readonly reminder: Reminder; readonly message: string; readonly messageId: number }[] = [];
  let failed = 0;
  for (const reminder of dueReminders) {
    // Another check may have sent it in the meantime.
    if (!(await claimReminderForSending(reminder._id, reminder.chatId))) continue;
    try {
      const message = `🔔 *Reminder*\n${reminder.message}\n_Due: ${reminder.dueDate.toLocaleString('en-US', {
        timeZone: DEFAULT_TIMEZONE,
        dateStyle: 'full',
        timeStyle: 'short',
      })}_`;

      const { message_id: messageId } = await bot.api.sendMessage(reminder.chatId, message, {
        parse_mode: 'Markdown',
        reply_markup: buildReminderKeyboard(reminder._id.toString(), reminder.recipient && [reminder.recipient]),
      });
      await markReminderNotified(reminder._id, reminder.chatId);

      sentReminders.push({ reminder, message, messageId });

      logger.log(`Sent reminder ${reminder._id.toString()} to chat ${reminder.chatId}`);
    } catch (err) {
      failed += 1;
      await releaseReminderClaim(reminder._id, reminder.chatId);
      logger.error(`Failed to send reminder ${reminder._id.toString()} to chat ${reminder.chatId}: ${getErrorMessage(err)}`);
    }
  }

  // After every reminder is out: recording waits for any agent turn running in the chat, and a slow model never delays one either.
  for (const { reminder, message, messageId } of sentReminders) {
    await chatbotService.recordProactiveMessage(reminder.chatId, message, 'reminder');
    await addOpenChatButtons(bot, reminder, messageId);
  }

  if (failed > 0) {
    throw new Error(`Failed to send ${failed} of ${dueReminders.length} due reminder(s)`);
  }
}

export async function reminderCheck(bot: Bot, chatbotService: ChatbotService): Promise<void> {
  try {
    await sendDueReminders(bot, chatbotService);
  } catch (err) {
    logger.error(`Failed to check reminders: ${getErrorMessage(err)}`);
  }
}
