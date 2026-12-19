import { toZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getStartOfDay } from '@core/utils';

export type WeekRange = {
  readonly weekStart: Date; // Sunday 00:00 in DEFAULT_TIMEZONE
  readonly weekEnd: Date; // the last millisecond of Saturday
};

export function getWeekday(date: Date): number {
  return toZonedTime(date, DEFAULT_TIMEZONE).getDay(); // 0 = Sunday
}

export function getWeekRange(now: Date = new Date()): WeekRange {
  const weekday = getWeekday(now);
  return {
    weekStart: getStartOfDay(now, -weekday),
    weekEnd: new Date(getStartOfDay(now, 7 - weekday).getTime() - 1),
  };
}

// The distinct weekdays exercised this week, in the order of the given dates.
export function getExercisedWeekdays(dates: ReadonlyArray<Date>): number[] {
  const { weekStart, weekEnd } = getWeekRange();
  return [...new Set(dates.filter((date) => date >= weekStart && date <= weekEnd).map((date) => getWeekday(date)))];
}
