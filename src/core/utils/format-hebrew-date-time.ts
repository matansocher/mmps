import { formatInTimeZone } from 'date-fns-tz';
import { he } from 'date-fns/locale';
import { DEFAULT_TIMEZONE } from '@core/config';

// Format: "יום ראשון, 10 במאי, 12:00"
export function formatHebrewDateTime(date: Date): string {
  return formatInTimeZone(date, DEFAULT_TIMEZONE, "EEEE, d 'ב'MMMM, HH:mm", { locale: he });
}
