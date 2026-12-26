import { getLongestStreak, getStartOfDay, getStreak } from '@core/utils';
import { getExercises } from '../mongo';

// The current streak on the one day it first beats every earlier streak, and null on any other day.
// The days after it extend the record too, but only the first one is news.
export async function getNewStreakRecord(chatId: number): Promise<number | null> {
  const dates = (await getExercises(chatId)).map(({ createdAt }) => createdAt); // newest first
  const currentStreak = getStreak(dates);
  if (currentStreak <= 1) return null;
  const streakStart = getStartOfDay(dates[0], 1 - currentStreak);
  const previousBest = getLongestStreak(dates.filter((date) => date < streakStart));
  return currentStreak === Math.max(previousBest, 1) + 1 ? currentStreak : null;
}
