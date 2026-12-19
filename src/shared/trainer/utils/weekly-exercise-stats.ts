import { getLongestStreak, getStreak } from '@core/utils';
import { getExercises } from '../mongo';
import { getExercisedWeekdays, getWeekRange } from './get-week-range';

export type WeeklyExerciseStats = {
  readonly weekStart: Date;
  readonly weekEnd: Date;
  readonly exerciseCount: number; // days exercised this week
  readonly exercisedWeekdays: ReadonlyArray<number>; // 0 = Sunday
  readonly currentStreak: number; // consecutive days up to now, including days before this week
  readonly longestStreak: number;
};

export async function getWeeklyExerciseStats(chatId: number): Promise<WeeklyExerciseStats> {
  const exercises = await getExercises(chatId);
  const exerciseDates = exercises.map(({ createdAt }) => createdAt);

  const { weekStart, weekEnd } = getWeekRange();
  const exercisedWeekdays = getExercisedWeekdays(exerciseDates).sort((a, b) => a - b);

  return {
    weekStart,
    weekEnd,
    exerciseCount: exercisedWeekdays.length,
    exercisedWeekdays,
    currentStreak: getStreak(exerciseDates),
    longestStreak: getLongestStreak(exerciseDates),
  };
}
