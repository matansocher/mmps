import type { Bot } from 'grammy';
import type { z } from 'zod';
import type { JobHandler } from '@core/queue';
import { sendRichMessage } from '@services/telegram';
import type { telegramMessageJob } from '@shared/jobs';
import type { ChatbotService } from '../chatbot.service';
import { replaceRemoteMedia } from '../utils';

export function createTelegramMessageHandler(bot: Bot, chatbotService: ChatbotService): JobHandler<z.infer<typeof telegramMessageJob.schema>> {
  return {
    run: async ({ chatId, replyToMessageId, text, source, untrusted }) => {
      const form = replyToMessageId ? { reply_parameters: { message_id: replyToMessageId, allow_sending_without_reply: true } } : {};
      await sendRichMessage(bot, chatId, replaceRemoteMedia(text), form);
      // Not awaited: it can wait for a running turn, and a restart in that time would send the message again.
      void chatbotService.recordProactiveMessage(chatId, text, source, { untrusted });
    },
  };
}
