import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { DAYS_OF_WEEK, MY_USER_ID } from '@core/config';
import { getDateString, getErrorMessage, getLongestStreak, getStartOfDay, getStreak } from '@core/utils';
import { addExercise, getExercises, getTodayExercise, getWeekday, getWeekRange } from '@shared/trainer';

const schema = z.object({
  action: z.enum(['log', 'check_today', 'get_history', 'get_streaks']).describe('The action to perform'),
  limit: z.number().optional().default(100).describe('Limit for history retrieval'),
});

async function runner({ action, limit }: z.infer<typeof schema>) {
  try {
    const chatId = MY_USER_ID;

    switch (action) {
      case 'log': {
        await addExercise(chatId);

        const exercises = await getExercises(chatId);
        const exercisesDates = exercises.map((exercise) => exercise.createdAt);
        const currentStreak = getStreak(exercisesDates);
        const longestStreak = getLongestStreak(exercisesDates);

        const { weekStart, weekEnd } = getWeekRange();
        const thisWeekExercises = exercisesDates.filter((date) => date >= weekStart && date <= weekEnd);

        // A record is a streak of at least 2 days that beats every streak before today. Only the
        // first workout of the day can set it, so a second one doesn't announce it again.
        const todayStart = getStartOfDay();
        const previousDates = exercisesDates.filter((date) => date < todayStart);
        const isFirstToday = exercisesDates.length - previousDates.length === 1;
        const brokeRecord = isFirstToday && currentStreak > 1 && currentStreak > getLongestStreak(previousDates);

        return JSON.stringify({
          success: true,
          message: 'Exercise logged successfully',
          stats: {
            currentStreak,
            longestStreak,
            thisWeekCount: thisWeekExercises.length,
            totalExercises: exercises.length,
            brokeRecord,
          },
        });
      }

      case 'check_today': {
        const todayExercise = await getTodayExercise(chatId);
        return JSON.stringify({
          exercisedToday: !!todayExercise,
          message: todayExercise ? 'Already exercised today' : 'No exercise logged today',
        });
      }

      case 'get_history': {
        const exercises = await getExercises(chatId, limit);
        const exercisesDates = exercises.map((exercise) => exercise.createdAt);

        const exercisesByDate = exercises.reduce(
          (acc, exercise) => {
            const dateKey = getDateString(exercise.createdAt);
            if (!acc[dateKey]) {
              acc[dateKey] = [];
            }
            acc[dateKey].push(exercise.createdAt);
            return acc;
          },
          {} as Record<string, Date[]>,
        );

        return JSON.stringify({
          totalExercises: exercises.length,
          exercisesByDate: Object.keys(exercisesByDate).map((date) => ({
            date,
            count: exercisesByDate[date].length,
          })),
          latestExercises: exercisesDates.slice(0, 10).map((date) => date.toISOString()),
        });
      }

      case 'get_streaks': {
        const exercises = await getExercises(chatId);
        if (!exercises.length) {
          return JSON.stringify({
            currentStreak: 0,
            longestStreak: 0,
            message: 'No exercises recorded yet',
          });
        }

        const exercisesDates = exercises.map((exercise) => exercise.createdAt);
        const currentStreak = getStreak(exercisesDates);
        const longestStreak = getLongestStreak(exercisesDates);

        const { weekStart, weekEnd } = getWeekRange();
        const thisWeekExercises = exercisesDates.filter((date) => date >= weekStart && date <= weekEnd);

        const thisWeekDays = thisWeekExercises.map((date) => DAYS_OF_WEEK[getWeekday(date)]);

        return JSON.stringify({
          currentStreak,
          longestStreak,
          totalExercises: exercises.length,
          thisWeek: {
            count: thisWeekExercises.length,
            days: thisWeekDays,
          },
        });
      }

      default:
        return JSON.stringify({ error: 'Invalid action' });
    }
  } catch (err) {
    return JSON.stringify({ error: `Failed to perform exercise action: ${getErrorMessage(err)}` });
  }
}

export const exerciseTool = tool(runner, {
  name: 'exercise_tracker',
  description: `Manage exercise tracking - log exercises, check today's status, get history, and calculate streaks.

Log an exercise when the user says things like "I exercised", "just worked out", "finished my training", or "completed my workout".
After logging, reply with a short, encouraging confirmation. Do NOT mention the current streak or all-time exercise count. Use motivational emojis (💪🔥🏋️‍♂️🚀💯).`,
  schema,
});
