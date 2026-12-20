import { formatInTimeZone } from 'date-fns-tz';
import { InlineKeyboard } from 'grammy';
import { DEFAULT_TIMEZONE } from '@core/config';
import { formatEventWhen } from '../email-events';
import { parseLocalTime } from '../whatsapp/actions';
import { getNudgeTimes } from '../whatsapp/nudge';
import { EMAIL_DIGEST_CALLBACK_PREFIX } from './constants';
import type { ClaimKey, DigestAction, DigestItem, EmailDigest, EmailReminder } from './types';

// With these limits a full digest fits in one Telegram message.
export const MAX_ITEMS_PER_DIGEST = 6;
const MAX_FROM_CHARS = 60;
const MAX_SUBJECT_CHARS = 80;
const MAX_SUMMARY_CHARS = 160;
const MAX_TITLE_CHARS = 80;
const MAX_LOCATION_CHARS = 50;

const truncate = (text: string, maxChars: number) => (text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text);

export const claimKey = (action: DigestAction, index: number): ClaimKey => `${action}${index}`;

export const hasSuggestion = ({ event, reminder, needsReply }: DigestItem): boolean => Boolean(event || reminder || needsReply);

export const getEmailUrl = ({ threadId }: DigestItem) => `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(threadId)}`;

// "Dana Levi <dana@example.com>" -> "Dana Levi"
export const getSenderName = (from: string) =>
  from
    .replace(/<[^>]*>/g, '')
    .replace(/"/g, '')
    .trim() || from;

export const formatDue = (date: Date) => formatInTimeZone(date, DEFAULT_TIMEZONE, 'EEE d MMM, HH:mm');

// Null when the email suggests no time, or the time already passed and the owner has to pick one.
export function getDueDate({ dueAt }: EmailReminder, now: Date): Date | null {
  const date = parseLocalTime(dueAt);
  return date && date > now ? date : null;
}

function buildItemText(item: DigestItem, index: number, claimed: EmailDigest['claimed'], now: Date): string {
  const icon = (action: DigestAction, pending: string) => (claimed?.[claimKey(action, index)] ? '✅' : pending);
  const { from, subject, summary, event, reminder, needsReply } = item;
  const lines = [`${index + 1}. ${truncate(from, MAX_FROM_CHARS)} — ${truncate(subject, MAX_SUBJECT_CHARS)}`];
  if (summary) lines.push(truncate(summary, MAX_SUMMARY_CHARS));
  if (event) {
    const location = event.location ? ` · 📍 ${truncate(event.location, MAX_LOCATION_CHARS)}` : '';
    lines.push(`${icon('event', '📅')} ${truncate(event.title, MAX_TITLE_CHARS)} · ${formatEventWhen(event)}${location}`);
  }
  if (reminder) {
    const due = getDueDate(reminder, now);
    lines.push(`${icon('reminder', '⏰')} ${truncate(reminder.text, MAX_TITLE_CHARS)}${due ? ` · ${formatDue(due)}` : ''}`);
  }
  if (needsReply) lines.push(`${icon('reply', '↩️')} Waiting for your reply`);
  return lines.join('\n');
}

export function buildDigestScreen({ _id, items, claimed, createdAt }: EmailDigest, now: Date = new Date()) {
  const keyboard = new InlineKeyboard();
  for (const [index, item] of items.entries()) {
    if (!hasSuggestion(item)) continue;
    const number = index + 1;
    const addButton = (action: DigestAction, label: string) => {
      if (!claimed?.[claimKey(action, index)]) keyboard.text(label, `${EMAIL_DIGEST_CALLBACK_PREFIX}${action}:${_id.toHexString()}:${index}`);
    };
    if (item.event) addButton('event', `📅 Add ${number}`);
    if (item.reminder) addButton('reminder', `⏰ Remind ${number}`);
    if (item.needsReply) addButton('reply', `↩️ Reply later ${number}`);
    keyboard.url(`✉️ Open ${number}`, getEmailUrl(item)).row();
  }
  const text = [`📬 Email digest · ${formatDue(createdAt)}`, ...items.map((item, index) => buildItemText(item, index, claimed, now))].join('\n\n');
  return { text, options: { reply_markup: keyboard, link_preview_options: { is_disabled: true } } };
}

export function buildTimeKeyboard(action: DigestAction, digestId: string, index: number, now: Date = new Date()): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const [position, time] of getNudgeTimes(now).entries()) {
    keyboard.text(time.label, `${EMAIL_DIGEST_CALLBACK_PREFIX}${action}:${digestId}:${index}:${time.action}`);
    if (position % 2) keyboard.row();
  }
  return keyboard;
}
