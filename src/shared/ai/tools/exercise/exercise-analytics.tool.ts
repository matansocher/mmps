import { tool } from '@langchain/core/tools';
import { promises as fs } from 'fs';
import { env } from 'node:process';
import * as path from 'path';
import { z } from 'zod';
import { DAYS_OF_WEEK, LOCAL_FILES_PATH, MY_USER_ID } from '@core/config';
import { deleteFile, getErrorMessage, getLongestStreak, getStars, getStreak, Logger } from '@core/utils';
import { imgurUploadImage } from '@services/imgur';
import { createImage } from '@services/openai';
import { searchMeme } from '@services/tenor';
import { getExercises, getWeeklyExerciseStats } from '@shared/trainer';
import { BROKEN_RECORD_IMAGE_PROMPT, getLastWeekDates } from './utils';

const logger = new Logger('ai:tool:exercise-analytics');

async function createCelebrationImageUrl(prompt: string): Promise<string | undefined> {
  const imagePath = path.join(LOCAL_FILES_PATH, `exercise_record_${Date.now()}.png`);
  try {
    if (!env.IMGUR_CLIENT_ID) throw new Error('IMGUR_CLIENT_ID is not configured');
    await fs.writeFile(imagePath, await createImage(prompt));
    return await imgurUploadImage(env.IMGUR_CLIENT_ID, imagePath);
  } catch (err) {
    logger.error(`Failed to create celebration image: ${getErrorMessage(err)}`);
    return undefined;
  } finally {
    await deleteFile(imagePath);
  }
}

const schema = z.object({
  action: z.enum(['weekly_summary', 'achievements', 'generate_reminder', 'check_record']).describe('The action to perform'),
});

async function runner({ action }: z.infer<typeof schema>) {
  try {
    const chatId = MY_USER_ID;

    switch (action) {
      case 'weekly_summary': {
        const stats = await getWeeklyExerciseStats(chatId);

        return JSON.stringify({
          weekSummary: {
            exerciseCount: stats.exerciseCount,
            exerciseDays: stats.exercisedWeekdays.map((weekday) => DAYS_OF_WEEK[weekday]),
            weekRating: getStars(stats.exerciseCount),
            currentStreak: stats.currentStreak,
            longestStreak: stats.longestStreak,
            dateRange: {
              from: stats.weekStart.toISOString().split('T')[0],
              to: stats.weekEnd.toISOString().split('T')[0],
            },
          },
          message: 'Weekly summary generated successfully',
        });
      }

      case 'achievements': {
        const exercises = await getExercises(chatId);

        if (!exercises?.length) {
          return JSON.stringify({
            hasExercises: false,
            message: 'No exercises recorded yet. Time to get started!',
          });
        }

        const exercisesDates = exercises.map((exercise) => exercise.createdAt);
        const currentStreak = getStreak(exercisesDates);
        const longestStreak = getLongestStreak(exercisesDates);

        const { lastSunday, lastSaturday } = getLastWeekDates();
        const lastWeekExercises = exercisesDates.filter((exerciseDate) => {
          return exerciseDate.getTime() > lastSunday.getTime() && exerciseDate.getTime() < lastSaturday.getTime();
        });

        const exercisesDays = lastWeekExercises.map((exerciseDate) => DAYS_OF_WEEK[exerciseDate.getDay()]);
        const weekStars = getStars(lastWeekExercises.length);

        return JSON.stringify({
          hasExercises: true,
          achievements: {
            totalExercises: exercises.length,
            currentStreak,
            longestStreak,
            thisWeek: {
              count: lastWeekExercises.length,
              days: exercisesDays,
              rating: weekStars,
            },
            firstExercise: exercises[exercises.length - 1].createdAt,
            lastExercise: exercises[0].createdAt,
          },
          message: 'Achievements retrieved successfully',
        });
      }

      case 'generate_reminder': {
        const memeUrl = await searchMeme('funny lazy workout');

        return JSON.stringify({
          reminderType: 'motivational',
          memeUrl: memeUrl || null,
          defaultEmojis: '🦔🦔🦔🦔',
          message: memeUrl ? 'Motivational meme found' : 'Using default emoji reminder',
        });
      }

      case 'check_record': {
        const exercises = await getExercises(chatId);
        const exercisesDates = exercises.map((exercise) => exercise.createdAt);

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const currentStreak = getStreak([...exercisesDates, today]);
        const previousLongestStreak = getLongestStreak(exercisesDates.slice(1)); // Exclude today's exercise

        const brokeRecord = currentStreak > 1 && currentStreak > previousLongestStreak;

        if (brokeRecord) {
          const prompt = BROKEN_RECORD_IMAGE_PROMPT.replace('{streak}', `${currentStreak}`);
          const imageUrl = await createCelebrationImageUrl(prompt);

          return JSON.stringify({
            brokeRecord: true,
            newRecord: currentStreak,
            previousRecord: previousLongestStreak,
            celebrationImageUrl: imageUrl,
            message: `New record! ${currentStreak} days in a row!`,
          });
        }

        return JSON.stringify({
          brokeRecord: false,
          currentStreak,
          longestStreak: getLongestStreak(exercisesDates),
          message: 'No new record',
        });
      }

      default:
        return JSON.stringify({ error: 'Invalid action' });
    }
  } catch (err) {
    return JSON.stringify({ error: `Failed to generate analytics: ${getErrorMessage(err)}` });
  }
}

export const exerciseAnalyticsTool = tool(runner, {
  name: 'exercise_analytics',
  description: 'Generate exercise analytics, summaries, achievements, and motivational content',
  schema,
});
