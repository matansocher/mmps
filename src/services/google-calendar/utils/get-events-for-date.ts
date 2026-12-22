import { getDateString, getStartOfDay } from '@core/utils';
import { CalendarEvent } from '../types';
import { listEvents } from './list-events';

export async function getEventsForDate(date: Date = new Date()): Promise<CalendarEvent[]> {
  const dayStart = getStartOfDay(date);
  const events = await listEvents({ timeMin: dayStart.toISOString(), timeMax: getStartOfDay(date, 1).toISOString() });

  // Google also returns events still running from an earlier day, so keep only the ones starting on this day.
  // It omits the title of untitled events.
  return events
    .filter(({ start }) => (start.dateTime ? new Date(start.dateTime) >= dayStart : start.date === getDateString(date)))
    .map((event) => ({ ...event, summary: event.summary ?? '(No title)' }));
}
