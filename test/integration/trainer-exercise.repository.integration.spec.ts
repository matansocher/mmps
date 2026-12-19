import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getMongoCollection } from '@core/mongo';
import type { Exercise } from '@shared/trainer';
import { DB_NAME } from '@shared/trainer/mongo/constants';
import { addExercise, getExercises, getTodayExercise } from '@shared/trainer/mongo/exercise.repository';
import { clearCollection, startMongoContainer, stopMongoContainer } from './helpers/mongo-container';

const COLLECTION_NAME = 'Exercise';

async function seedExercises(chatId: number, ...dates: string[]): Promise<void> {
  await getMongoCollection<Omit<Exercise, '_id'>>(DB_NAME, COLLECTION_NAME).insertMany(dates.map((date) => ({ chatId, createdAt: new Date(date) })));
}

describe('trainer exercise repository', () => {
  beforeAll(async () => {
    await startMongoContainer(DB_NAME);
  }, 30_000);

  afterEach(async () => {
    await clearCollection(DB_NAME, COLLECTION_NAME);
  });

  afterAll(async () => {
    await stopMongoContainer();
  });

  describe('addExercise', () => {
    it('should insert an exercise with chatId and createdAt', async () => {
      expect(await addExercise(123)).toBe(true);

      const exercises = await getExercises(123);
      expect(exercises).toEqual([{ _id: expect.anything(), chatId: 123, createdAt: expect.any(Date) }]);
    });

    it('should log only once per day', async () => {
      expect(await addExercise(123)).toBe(true);
      expect(await addExercise(123)).toBe(false);

      expect(await getExercises(123)).toHaveLength(1);
    });

    it('should log today when only earlier days were logged', async () => {
      await seedExercises(123, '2026-08-01T16:00:00Z');

      expect(await addExercise(123)).toBe(true);
      expect(await getExercises(123)).toHaveLength(2);
    });
  });

  describe('getTodayExercise', () => {
    it('should return an exercise created today', async () => {
      await addExercise(123);

      const exercise = await getTodayExercise(123);

      expect(exercise).not.toBeNull();
      expect(exercise?.chatId).toBe(123);
    });

    it('should return null if no exercise today', async () => {
      const exercise = await getTodayExercise(123);
      expect(exercise).toBeNull();
    });

    it('should not return exercises from other users', async () => {
      await addExercise(999);

      const exercise = await getTodayExercise(123);
      expect(exercise).toBeNull();
    });
  });

  describe('getExercises', () => {
    it('should return exercises sorted by createdAt descending', async () => {
      await seedExercises(123, '2026-08-02T16:00:00Z', '2026-08-03T16:00:00Z', '2026-08-01T16:00:00Z');

      const exercises = await getExercises(123);

      expect(exercises).toHaveLength(3);
      // Verify descending order
      for (let i = 0; i < exercises.length - 1; i++) {
        expect(exercises[i].createdAt.getTime()).toBeGreaterThanOrEqual(exercises[i + 1].createdAt.getTime());
      }
    });

    it('should respect the limit parameter', async () => {
      await seedExercises(123, '2026-08-02T16:00:00Z', '2026-08-03T16:00:00Z', '2026-08-01T16:00:00Z');

      const exercises = await getExercises(123, 2);

      expect(exercises).toHaveLength(2);
    });

    it('should only return exercises for the given chatId', async () => {
      await seedExercises(100, '2026-08-01T16:00:00Z', '2026-08-02T16:00:00Z');
      await seedExercises(200, '2026-08-01T16:00:00Z');

      const exercises = await getExercises(100);

      expect(exercises).toHaveLength(2);
      expect(exercises.every((e) => e.chatId === 100)).toBe(true);
    });
  });
});
