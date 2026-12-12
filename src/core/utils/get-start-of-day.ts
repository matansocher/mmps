import { fromZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getDateString } from './get-date-string';

const DAY_MS = 24 * 60 * 60 * 1000;

// The instant of midnight in DEFAULT_TIMEZONE, whatever the server's own timezone is.
// dayOffset counts calendar days, which last 23 or 25 hours around a clock change.
export function getStartOfDay(date: Date = new Date(), dayOffset: number = 0): Date {
  const utcMidnight = Date.parse(`${getDateString(date)}T00:00:00Z`);
  const day = new Date(utcMidnight + dayOffset * DAY_MS).toISOString().slice(0, 10);
  return fromZonedTime(`${day}T00:00:00`, DEFAULT_TIMEZONE);
}
