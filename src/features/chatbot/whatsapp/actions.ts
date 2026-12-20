import { addMinutes } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { z } from 'zod';
import { DEFAULT_TIMEZONE, MY_USER_ID } from '@core/config';
import { createEvent } from '@services/google-calendar';
import { createReminder } from '@shared/reminders';

export const WHATSAPP_ACTION_PREFIX = 'wa:create:v1:';

export const suggestionSchema = z.object({
  type: z.enum(['calendar', 'reminder']),
  title: z.string(),
  localStart: z.string().nullable().describe('Jerusalem YYYY-MM-DDTHH:mm if agreed, YYYY-MM-DD if only the date is known, or null if unscheduled. Never invent a time.'),
  localEnd: z.string().nullable().describe('Explicit end of the event in the same format, otherwise null'),
});

export type Suggestion = z.infer<typeof suggestionSchema>;

export function parseLocalTime(value: string | null): Date | null {
  if (value === null || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const instant = fromZonedTime(value, DEFAULT_TIMEZONE);
  return Number.isFinite(instant.valueOf()) && formatInTimeZone(instant, DEFAULT_TIMEZONE, "yyyy-MM-dd'T'HH:mm") === value ? instant : null;
}

export function isFutureSuggestion(action: Suggestion, now: Date): boolean {
  const start = parseLocalTime(action.localStart);
  if (!start || start <= now || !action.title.trim() || action.title.length > 100 || /[\p{Cc}\p{Cf}]/u.test(action.title)) return false;
  if (action.localEnd === null) return true;
  const end = parseLocalTime(action.localEnd);
  return action.type === 'calendar' && end !== null && end > start;
}

export function isSelectableSuggestion(action: Suggestion, now: Date): boolean {
  if (isFutureSuggestion(action, now)) return true;
  if (!action.title.trim() || action.title.length > 100 || /[\p{Cc}\p{Cf}]/u.test(action.title) || action.localEnd !== null) return false;
  return action.localStart === null || (Boolean(parseLocalTime(`${action.localStart}T12:00`)) && action.localStart >= formatInTimeZone(now, DEFAULT_TIMEZONE, 'yyyy-MM-dd'));
}

export function suggestionLabel(action: Suggestion): string {
  const time = action.localStart?.replace('T', ' ') ?? 'ללא מועד';
  return `${action.type === 'calendar' ? '📅' : '⏰'} ${action.title} · ${time}${action.localEnd ? ` – ${action.localEnd.replace('T', ' ')}` : action.type === 'calendar' ? ' (30 דק׳)' : ''}`;
}

// WhatsApp text is only ever a literal event title/reminder body, never an agent prompt.
export async function executeWhatsAppAction(instruction: string) {
  const action = suggestionSchema.strict().parse(JSON.parse(instruction.slice(WHATSAPP_ACTION_PREFIX.length)));
  const start = parseLocalTime(action.localStart);
  const end = action.localEnd ? parseLocalTime(action.localEnd) : start && addMinutes(start, 30);
  if (!start || !end || !isFutureSuggestion(action, new Date())) return { ok: false, text: 'הפעולה לא תקינה או שהמועד כבר עבר.' };
  if (action.type === 'reminder') {
    await createReminder({ chatId: MY_USER_ID, message: action.title, dueDate: start });
  } else {
    await createEvent({ summary: action.title, start: { dateTime: start.toISOString(), timeZone: DEFAULT_TIMEZONE }, end: { dateTime: end.toISOString(), timeZone: DEFAULT_TIMEZONE } });
  }
  return { ok: true, text: suggestionLabel(action) };
}
