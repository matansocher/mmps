import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { type Context, InlineKeyboard } from 'grammy';
import { DEFAULT_TIMEZONE, MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { createReminder } from '@shared/reminders';
import type { ChatbotService } from '../chatbot.service';
import { SMS_CALLBACK_PREFIX } from './constants';
import { claimSms, resolveSms } from './sms.repository';
import type { SmsReminderSuggestion } from './types';

const logger = new Logger('chatbot:sms:actions');

export type SmsAction = 'remind' | 'dismiss';

export type ParsedSmsCallback = {
  readonly action: SmsAction;
  readonly smsId: string;
};

export function buildSmsCallbackData(action: SmsAction, smsId: string): string {
  return `${SMS_CALLBACK_PREFIX}${action}:${smsId}`;
}

export function parseSmsCallbackData(data: string): ParsedSmsCallback | null {
  const match = /^sms:(remind|dismiss):([a-f0-9]{24})$/.exec(data);
  if (!match) return null;
  return { action: match[1] === 'remind' ? 'remind' : 'dismiss', smsId: match[2] };
}

export function buildSmsKeyboard(smsId: string): InlineKeyboard {
  return new InlineKeyboard().text('⏰ Remind me', buildSmsCallbackData('remind', smsId)).text('❌ Dismiss', buildSmsCallbackData('dismiss', smsId));
}

export function formatReminderTime(dueDate: Date): string {
  return format(toZonedTime(dueDate, DEFAULT_TIMEZONE), 'EEE, d MMM HH:mm');
}

export function buildSmsSuggestionText(sender: string, summary: string, suggestion: SmsReminderSuggestion): string {
  return [`📱 SMS from ${sender}`, summary, '', `⏰ Remind you: ${suggestion.text}`, `🗓 ${formatReminderTime(suggestion.dueDate)}`].join('\n');
}

export async function handleSmsCallback(ctx: Context, chatbotService: ChatbotService): Promise<void> {
  const parsed = parseSmsCallbackData(ctx.callbackQuery?.data ?? '');
  if (!parsed || ctx.from?.id !== MY_USER_ID) {
    await ctx.answerCallbackQuery().catch(() => {});
    return;
  }

  const sms = await claimSms(parsed.smsId).catch((err) => {
    logger.error(`Failed to claim SMS suggestion: ${getErrorMessage(err)}`);
    return null;
  });
  if (!sms?.suggestion) {
    await ctx.answerCallbackQuery({ text: 'Already handled.' }).catch(() => {});
    return;
  }

  const text = ctx.callbackQuery?.message?.text ?? '';
  try {
    if (parsed.action === 'dismiss') {
      await resolveSms(parsed.smsId, 'dismissed');
      await ctx.editMessageText(`❌ Dismissed\n\n${text}`).catch(() => {});
      await ctx.answerCallbackQuery({ text: 'Dismissed' }).catch(() => {});
      return;
    }

    const { text: reminderText, dueDate } = sms.suggestion;
    const { insertedId } = await createReminder({ chatId: MY_USER_ID, message: reminderText, dueDate });
    await resolveSms(parsed.smsId, 'reminded', insertedId.toHexString());
    const confirmation = `⏰ Reminder set for ${formatReminderTime(dueDate)}: ${reminderText}`;
    await ctx.editMessageText(`${confirmation}\n\n${text}`).catch(() => {});
    await ctx.answerCallbackQuery({ text: 'Reminder set' }).catch(() => {});
    await chatbotService.recordProactiveMessage(MY_USER_ID, confirmation, 'sms');
  } catch (err) {
    logger.error(`Error handling SMS callback: ${getErrorMessage(err)}`);
    await resolveSms(parsed.smsId, 'pending').catch(() => {});
    await ctx.answerCallbackQuery({ text: 'Something went wrong. Please try again.', show_alert: true }).catch(() => {});
  }
}
