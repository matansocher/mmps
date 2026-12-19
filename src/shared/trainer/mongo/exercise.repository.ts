import type { Filter } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { getStartOfDay } from '@core/utils';
import { Exercise } from '../types';
import { DB_NAME } from './constants';

const getCollection = () => getMongoCollection<Exercise>(DB_NAME, 'Exercise');

function getTodayFilter(chatId: number, now: Date): Filter<Exercise> {
  return { chatId, createdAt: { $gte: getStartOfDay(now), $lt: getStartOfDay(now, 1) } };
}

// Logs at most one exercise per day. Returns false when today was already logged.
export async function addExercise(chatId: number): Promise<boolean> {
  const exerciseCollection = getCollection();
  const now = new Date();
  const { upsertedCount } = await exerciseCollection.updateOne(getTodayFilter(chatId, now), { $setOnInsert: { createdAt: now } }, { upsert: true });
  return upsertedCount === 1;
}

export async function getTodayExercise(chatId: number): Promise<Exercise | null> {
  const exerciseCollection = getCollection();
  return exerciseCollection.findOne(getTodayFilter(chatId, new Date()));
}

export async function getExercises(chatId: number, limit: number = 1000): Promise<Exercise[]> {
  const exerciseCollection = getCollection();
  return exerciseCollection.find({ chatId }).sort({ createdAt: -1 }).limit(limit).toArray();
}
