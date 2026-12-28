import { addDays, set } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { InlineKeyboard } from 'grammy';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getWhatsAppChatUrl, type WhatsAppRecipient } from '@shared/whatsapp-outbox';

export const REMINDER_ACTION_PREFIX = 'reminder';

export type ReminderAction = 'snooze' | 'done';
export type ReminderSnoozeOption = '15m' | '1h' | '3h' | 'morning';

const TOMORROW_MORNING_HOUR = 9;

export function buildReminderCallbackData(action: ReminderAction, reminderId: string, option?: ReminderSnoozeOption): string {
  return [REMINDER_ACTION_PREFIX, action, reminderId, option].filter(Boolean).join(':');
}

export type ParsedReminderCallback = {
  readonly action: ReminderAction;
  readonly reminderId: string;
  readonly option?: ReminderSnoozeOption;
};

export function parseReminderCallbackData(data: string): ParsedReminderCallback | null {
  const [prefix, action, reminderId, option] = data.split(':');
  if (prefix !== REMINDER_ACTION_PREFIX || !reminderId) {
    return null;
  }
  if (action !== 'snooze' && action !== 'done') {
    return null;
  }
  return { action: action as ReminderAction, reminderId, option: option as ReminderSnoozeOption | undefined };
}

export function buildReminderKeyboard(reminderId: string, recipients: readonly WhatsAppRecipient[] = []): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const recipient of recipients) {
    const url = getWhatsAppChatUrl(recipient);
    if (url) keyboard.url(`💬 פתיחת צ׳אט עם ${recipient.name}`, url).row();
  }
  return keyboard
    .text('😴 15 דקות', buildReminderCallbackData('snooze', reminderId, '15m'))
    .text('😴 שעה', buildReminderCallbackData('snooze', reminderId, '1h'))
    .text('😴 3 שעות', buildReminderCallbackData('snooze', reminderId, '3h'))
    .row()
    .text('🌅 מחר בבוקר', buildReminderCallbackData('snooze', reminderId, 'morning'))
    .row()
    .text('✅ בוצע', buildReminderCallbackData('done', reminderId));
}

export function resolveSnoozeUntil(option: ReminderSnoozeOption, now: Date = new Date()): Date {
  switch (option) {
    case '15m':
      return new Date(now.getTime() + 15 * 60 * 1000);
    case '1h':
      return new Date(now.getTime() + 60 * 60 * 1000);
    case '3h':
      return new Date(now.getTime() + 3 * 60 * 60 * 1000);
    case 'morning': {
      const zonedNow = toZonedTime(now, DEFAULT_TIMEZONE);
      const zonedTomorrowMorning = set(addDays(zonedNow, 1), { hours: TOMORROW_MORNING_HOUR, minutes: 0, seconds: 0, milliseconds: 0 });
      return fromZonedTime(zonedTomorrowMorning, DEFAULT_TIMEZONE);
    }
  }
}

export function describeSnoozeOption(option: ReminderSnoozeOption): string {
  switch (option) {
    case '15m':
      return 'ב-15 דקות';
    case '1h':
      return 'בשעה';
    case '3h':
      return 'ב-3 שעות';
    case 'morning':
      return 'למחר בבוקר';
  }
}
