import type { Context } from 'grammy';
import type { UserDetails } from '../types';

export function getUserDetails(ctx: Context): UserDetails {
  const { chat, from } = ctx;
  if (!chat || !from) throw new Error(`Telegram update ${ctx.update.update_id} has no chat or sender`);
  return {
    chatId: chat.id,
    telegramUserId: from.id,
    firstName: from.first_name,
    lastName: from.last_name ?? null,
    username: from.username ?? null,
  };
}
