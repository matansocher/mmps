import type { Bot } from 'grammy';
import { sendShortenedMessage } from '@services/telegram';

// Titles from external feeds can break Telegram's Markdown parser, so retry once as plain text.
// A failed retry rejects, which lets the caller decide what to do about the undelivered message.
export async function sendMarkdownMessage(bot: Bot, chatId: number, message: string): Promise<void> {
  try {
    await sendShortenedMessage(bot, chatId, message, { parse_mode: 'Markdown' });
  } catch {
    await sendShortenedMessage(bot, chatId, message.replace(/[*_`[\]]/g, ''));
  }
}
