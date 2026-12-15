import { tool } from '@langchain/core/tools';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { z } from 'zod';
import { getDateString, getStartOfDay } from '@core/utils';
import { listEvents } from '@services/google-calendar';
import type { CalendarEvent } from '@services/google-calendar';

const DEFAULT_DAYS = 30;
const MAX_DAYS = 365;

const schema = z.object({
  days: z.number().int().min(1).max(MAX_DAYS).optional().describe(`How many days ahead to look, including today (default ${DEFAULT_DAYS})`),
});

export type UpcomingBirthday = {
  readonly name: string;
  readonly title: string;
  readonly date: string; // Format: "YYYY-MM-DD"
  readonly daysUntil: number;
};

export type UpcomingBirthdays = {
  readonly today: string; // Format: "YYYY-MM-DD"
  readonly birthdays: UpcomingBirthday[];
};

// "Dana's birthday" / "Birthday - Dana" → "Dana"
function extractName(title: string): string {
  const name = title
    .replace(/'s\s+birthday/i, '')
    .replace(/birthday/i, '')
    .replace(/^[\s\-:🎂🎉]+|[\s\-:🎂🎉]+$/gu, '')
    .trim();
  return name || title;
}

export function toUpcomingBirthdays(events: CalendarEvent[], today: string): UpcomingBirthdays {
  // Same convention as the birthday reminder: an all-day event whose title mentions "birthday"
  const birthdays = events
    .flatMap(({ summary, start: { date } }) =>
      date && summary?.toLowerCase().includes('birthday') ? [{ name: extractName(summary), title: summary, date, daysUntil: differenceInCalendarDays(parseISO(date), parseISO(today)) }] : [],
    )
    .filter(({ daysUntil }) => daysUntil >= 0)
    .sort((a, b) => a.daysUntil - b.daysUntil);
  return { today, birthdays };
}

async function runner({ days = DEFAULT_DAYS }: z.infer<typeof schema>): Promise<UpcomingBirthdays> {
  const now = new Date();
  const events = await listEvents({ timeMin: getStartOfDay(now).toISOString(), timeMax: getStartOfDay(now, days).toISOString(), q: 'birthday' });
  return toUpcomingBirthdays(events ?? [], getDateString(now));
}

export const upcomingBirthdaysTool = tool(runner, {
  name: 'upcoming_birthdays',
  description:
    'Upcoming birthdays from the calendar (all-day events whose title mentions "birthday"), soonest first. Returns JSON: today, and birthdays with name, title, date (YYYY-MM-DD) and daysUntil (0 = today). Read-only, suited to widgets.',
  schema,
});
