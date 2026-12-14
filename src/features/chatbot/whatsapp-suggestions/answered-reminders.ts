import { getErrorMessage, Logger } from '@core/utils';
import { getOpenRecipientReminders, updateReminderStatus } from '@shared/reminders';
import { getWhatsAppContact } from '@shared/whatsapp-outbox';

const logger = new Logger('chatbot:whatsapp-suggestion:answered');

// A reminder to write to someone is done once the owner wrote in that chat, whatever it was about.
export async function closeAnsweredReminders(): Promise<void> {
  try {
    for (const { _id, chatId, recipient, createdAt } of await getOpenRecipientReminders()) {
      const ownerWroteAt = (await getWhatsAppContact(recipient.chatId))?.ownerWroteAt;
      if (ownerWroteAt && ownerWroteAt > createdAt) await updateReminderStatus(_id, chatId, 'completed', ownerWroteAt);
    }
  } catch (err) {
    logger.error(`Failed to close answered WhatsApp reminders: ${getErrorMessage(err)}`);
  }
}
