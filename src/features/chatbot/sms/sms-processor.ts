import type { Bot } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { Logger } from '@core/utils';
import { CHATBOT_CONFIG } from '../chatbot.config';
import type { ChatbotService } from '../chatbot.service';
import { buildSmsKeyboard, buildSmsSuggestionText } from './sms-actions';
import { buildSmsHash, isOneTimeCode } from './sms-filter';
import { triageSms } from './sms-triage';
import { isSmsSeen, saveSms, setSmsMessageId } from './sms.repository';
import type { IncomingSms } from './types';

const logger = new Logger('chatbot:sms');

// Spam and ads are only stored: an SMS can't be deleted from the server, so there is nothing to offer.
export async function processIncomingSms(bot: Bot, chatbotService: ChatbotService, sms: IncomingSms): Promise<void> {
  try {
    if (isOneTimeCode(sms.body)) {
      logger.log('Skipped a one-time code SMS');
      return;
    }

    const hash = buildSmsHash(sms.sender, sms.body, sms.receivedAt);
    if (await isSmsSeen(hash)) return;

    const { category, spamProbability, summary, suggestion } = await triageSms(sms, CHATBOT_CONFIG.sms.spamThreshold);
    const id = await saveSms({
      hash,
      sender: sms.sender,
      summary,
      category,
      spamProbability,
      status: suggestion ? 'pending' : 'none',
      receivedAt: sms.receivedAt,
      ...(suggestion ? { suggestion } : {}),
    });
    logger.log(`Triaged an SMS: ${category} (spam ${spamProbability.toFixed(2)}), suggestion: ${suggestion ? 'yes' : 'no'}`);
    if (!id || !suggestion) return;

    const text = buildSmsSuggestionText(sms.sender, summary, suggestion);
    const sent = await bot.api.sendMessage(MY_USER_ID, text, { reply_markup: buildSmsKeyboard(id) });
    await setSmsMessageId(id, sent.message_id);
    await chatbotService.recordProactiveMessage(MY_USER_ID, text, 'sms');
  } catch (err) {
    // Model and Telegram errors can quote the SMS, so only the error type is logged.
    logger.error(`Failed to process an SMS: ${err instanceof Error ? err.name : 'unknown error'}`);
  }
}
