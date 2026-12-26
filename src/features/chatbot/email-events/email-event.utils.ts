import { addDays, addMinutes, format, parse } from 'date-fns';
import { he } from 'date-fns/locale';
import { DEFAULT_TIMEZONE } from '@core/config';
import type { CalendarEvent } from '@services/google-calendar';
import type { EmailEventDetails } from './types';

const DEFAULT_DURATION_MINUTES = 60;
const LOCAL_DATE_TIME_FORMAT = "yyyy-MM-dd'T'HH:mm:ss";

const parseLocal = (date: string, time: string): Date => parse(`${date} ${time}`, 'yyyy-MM-dd HH:mm', new Date());

export function buildCalendarEvent(event: EmailEventDetails): CalendarEvent {
  const base = { summary: event.title, ...(event.location ? { location: event.location } : {}), ...(event.description ? { description: event.description } : {}) };

  if (!event.startTime) {
    const lastDay = event.endDate && event.endDate > event.date ? event.endDate : event.date;
    const exclusiveEnd = format(addDays(parse(lastDay, 'yyyy-MM-dd', new Date()), 1), 'yyyy-MM-dd');
    return { ...base, start: { date: event.date }, end: { date: exclusiveEnd } };
  }

  const start = parseLocal(event.date, event.startTime);
  const explicitEnd = event.endTime ? parseLocal(event.endDate ?? event.date, event.endTime) : null;
  const end = explicitEnd && explicitEnd > start ? explicitEnd : addMinutes(start, DEFAULT_DURATION_MINUTES);
  return {
    ...base,
    start: { dateTime: format(start, LOCAL_DATE_TIME_FORMAT), timeZone: DEFAULT_TIMEZONE },
    end: { dateTime: format(end, LOCAL_DATE_TIME_FORMAT), timeZone: DEFAULT_TIMEZONE },
  };
}

// Format: "יום ראשון, 10 במאי 2026"
const formatDay = (date: string): string => format(parse(date, 'yyyy-MM-dd', new Date()), "EEEE, d 'ב'MMMM yyyy", { locale: he });

export function formatEventWhen(event: EmailEventDetails): string {
  const day = formatDay(event.date);
  const endDay = event.endDate && event.endDate !== event.date ? formatDay(event.endDate) : null;
  if (!event.startTime) {
    return endDay ? `${day} – ${endDay} (כל היום)` : `${day} (כל היום)`;
  }
  const time = event.endTime ? `${event.startTime}–${event.endTime}` : event.startTime;
  return endDay ? `${day} ${event.startTime} – ${endDay} ${event.endTime ?? ''}`.trim() : `${day} · ${time}`;
}
