import { addHours } from 'date-fns';
import type { Bot, Context } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { deleteEvent, getEvent, updateEvent } from '@services/google-calendar';
import type { CalendarEvent } from '@services/google-calendar';
import { deleteReminder, getReminderById, updateReminder } from '@shared/reminders';
import { buildReceiptKeyboard, buildReceiptText, parseReceiptCallbackData, type Receipt, type ReceiptCallback } from './receipt-view';

const logger = new Logger('chatbot:receipts');

const GONE_TEXT = 'זה כבר בוטל או הסתיים.';

type EventTime = CalendarEvent['start'];

const addHour = (time: EventTime): EventTime => ({ ...time, dateTime: time.dateTime && addHours(new Date(time.dateTime), 1).toISOString() });

async function undo({ kind, id }: ReceiptCallback): Promise<boolean> {
  if (kind === 'reminder') return deleteReminder(id, MY_USER_ID);
  if ((await getEvent(id)).status === 'cancelled') return false;
  await deleteEvent(id);
  return true;
}

// Returns null when it is too late to move it.
async function moveLater({ kind, id }: ReceiptCallback): Promise<Receipt | null> {
  if (kind === 'reminder') {
    const reminder = await getReminderById(id, MY_USER_ID);
    // A reminder that was sent already is snoozed from its own buttons.
    if (!reminder || reminder.status !== 'pending' || reminder.notifiedAt) return null;
    const dueDate = addHours(reminder.dueDate, 1);
    await updateReminder(id, MY_USER_ID, { dueDate });
    return { kind, id, title: reminder.message, start: dueDate.toISOString() };
  }
  const event = await getEvent(id);
  if (event.status === 'cancelled' || !event.start.dateTime) return null;
  const start = addHour(event.start);
  await updateEvent(id, { start, end: addHour(event.end) });
  return { kind, id, title: event.summary, start: start.dateTime ?? event.start.dateTime };
}

export async function sendReceipt(bot: Bot, chatId: number, receipt: Receipt): Promise<void> {
  await bot.api.sendMessage(chatId, buildReceiptText(receipt), { reply_markup: buildReceiptKeyboard(receipt) });
}

export async function handleReceiptCallback(ctx: Context): Promise<void> {
  const callback = parseReceiptCallbackData(ctx.callbackQuery?.data ?? '');
  if (!callback || ctx.from?.id !== MY_USER_ID) {
    await ctx.answerCallbackQuery();
    return;
  }

  const receiptText = ctx.callbackQuery?.message?.text ?? '';
  try {
    if (callback.action === 'edit') {
      await ctx.answerCallbackQuery();
      // The answer is a reply to this message, so the agent sees which item it is about.
      await ctx.reply(`✏️ מה לשנות?\n\n${receiptText}`, { reply_markup: { force_reply: true, input_field_placeholder: 'למשל: להעביר למחר ב-9' } });
      return;
    }

    if (callback.action === 'undo') {
      const undone = await undo(callback);
      await ctx.editMessageText(`↩️ בוטל\n\n${receiptText}`).catch(() => {});
      await ctx.answerCallbackQuery({ text: undone ? 'בוטל' : GONE_TEXT });
      return;
    }

    const moved = await moveLater(callback);
    if (!moved) {
      await ctx.answerCallbackQuery({ text: GONE_TEXT, show_alert: true });
      return;
    }
    await ctx.editMessageText(buildReceiptText(moved), { reply_markup: buildReceiptKeyboard(moved) }).catch(() => {});
    await ctx.answerCallbackQuery({ text: 'נדחה בשעה' });
  } catch (err) {
    logger.error(`Failed to ${callback.action} a ${callback.kind}: ${getErrorMessage(err)}`);
    await ctx.answerCallbackQuery({ text: 'משהו השתבש. אפשר לנסות שוב.', show_alert: true }).catch(() => {});
  }
}
