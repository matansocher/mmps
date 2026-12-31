import { format, parseISO, subDays } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { NIGHT_END_HOUR } from './constants';
import type { TableRequest } from './types';

export function isAfterMidnight(time: string): boolean {
  return Number(time.slice(0, 2)) < NIGHT_END_HOUR;
}

// Tabit's pages count 00:00-04:59 as part of the evening before, and expect that evening's date.
export function getServiceDate({ date, time }: TableRequest): string {
  return isAfterMidnight(time) ? format(subDays(parseISO(date), 1), 'yyyy-MM-dd') : date;
}

export function getServiceTimestamp(request: TableRequest): Date {
  return fromZonedTime(`${getServiceDate(request)}T${request.time}`, DEFAULT_TIMEZONE);
}
