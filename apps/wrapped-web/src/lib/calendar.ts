const DAY_MS = 24 * 60 * 60 * 1000;

export function getDaysInYear(year: number): number {
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY_MS;
}

// 0 for January 1st
export function getDayIndex(date: string, year: number): number {
  return Math.round((Date.parse(date) - Date.UTC(year, 0, 1)) / DAY_MS);
}

export function getMonthName(dayIndex: number, year: number): string {
  return new Date(Date.UTC(year, 0, 1 + dayIndex)).toLocaleDateString('he-IL', { month: 'long', timeZone: 'UTC' });
}

export function getWeekdayName(weekday: number): string {
  // January 4th 1970 was a Sunday
  return new Date((3 + weekday) * DAY_MS).toLocaleDateString('he-IL', { weekday: 'long', timeZone: 'UTC' });
}

export function formatDate(date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }): string {
  return new Date(date).toLocaleDateString('he-IL', { ...options, timeZone: 'UTC' });
}
