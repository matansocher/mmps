import { getLongestStreak, getStreak } from '@core/utils';
import { getExercises } from '../mongo';
import { getWeekday, getWeekRange } from './get-week-range';

export type WeeklyExerciseStats = {
  readonly weekStart: Date;
  readonly weekEnd: Date;
  readonly exerciseCount: number;
  readonly exercisedWeekdays: ReadonlyArray<number>; // 0 = Sunday
  readonly currentStreak: number; // consecutive days up to now, including days before this week
  readonly longestStreak: number;
};

export async function getWeeklyExerciseStats(chatId: number): Promise<WeeklyExerciseStats> {
  const exercises = await getExercises(chatId);
  const exerciseDates = exercises.map(({ createdAt }) => createdAt);

  const { weekStart, weekEnd } = getWeekRange();
  const weekDates = exerciseDates.filter((date) => date.getTime() >= weekStart.getTime() && date.getTime() <= weekEnd.getTime());
  const exercisedWeekdays = [...new Set(weekDates.map((date) => getWeekday(date)))].sort((a, b) => a - b);

  return {
    weekStart,
    weekEnd,
    exerciseCount: weekDates.length,
    exercisedWeekdays,
    currentStreak: getStreak(exerciseDates),
    longestStreak: getLongestStreak(exerciseDates),
  };
}
