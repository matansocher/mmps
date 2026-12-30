import { getDayIndex, getDaysInYear } from './calendar';

const MONTH_NOTES = 5;
const MAX_CLIMB = 5;

// Turns the workouts into a melody: a silent day is a rest, and every day in a row climbs one note higher.
export function getYearNotes(days: readonly string[], year: number): Array<number | null> {
  const notes: Array<number | null> = Array.from({ length: getDaysInYear(year) }, () => null);
  let streak = 0;
  let previousDay = -2;
  for (const day of days) {
    const index = getDayIndex(day, year);
    streak = index === previousDay + 1 ? streak + 1 : 0;
    previousDay = index;
    notes[index] = (new Date(day).getUTCMonth() % MONTH_NOTES) + Math.min(streak, MAX_CLIMB);
  }
  return notes;
}
