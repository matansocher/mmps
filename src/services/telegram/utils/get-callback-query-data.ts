import type { Context } from 'grammy';
import type { InlineKeyboardMarkup } from 'grammy/types';
import type { UserDetails } from '../types';
import { getUserDetails } from './get-user-details';

export type CallbackQueryData = {
  readonly messageId: number;
  readonly callbackQueryId: string;
  readonly chatId: number;
  readonly date: number;
  readonly userDetails: UserDetails;
  readonly text: string | null;
  readonly data: string;
  readonly replyMarkup: InlineKeyboardMarkup | null;
};

export function getCallbackQueryData(ctx: Context): CallbackQueryData {
  const callbackQuery = ctx.callbackQuery;
  const message = callbackQuery?.message;
  if (!message || callbackQuery.data === undefined) throw new Error(`Telegram update ${ctx.update.update_id} has no callback message or data`);
  const userDetails = getUserDetails(ctx);
  return {
    messageId: message.message_id,
    callbackQueryId: callbackQuery.id,
    chatId: userDetails.chatId,
    date: message.date,
    userDetails,
    text: 'text' in message ? (message.text ?? null) : null,
    data: callbackQuery.data,
    replyMarkup: 'reply_markup' in message ? (message.reply_markup ?? null) : null,
  };
}
