import { InsertOneResult, ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { getStartOfDay } from '@core/utils';
import { Exercise } from '../types';
import { DB_NAME } from './constants';

const getCollection = () => getMongoCollection<Exercise>(DB_NAME, 'Exercise');

export async function addExercise(chatId: number): Promise<InsertOneResult<Exercise>> {
  const exerciseCollection = getCollection();
  const exercise = {
    _id: new ObjectId(),
    chatId,
    createdAt: new Date(),
  };
  return exerciseCollection.insertOne(exercise);
}

export async function getTodayExercise(chatId: number): Promise<Exercise | null> {
  const exerciseCollection = getCollection();
  const now = new Date();
  const filter = { chatId, createdAt: { $gte: getStartOfDay(now), $lt: getStartOfDay(now, 1) } };
  return exerciseCollection.findOne(filter);
}

export async function getExercises(chatId: number, limit: number = 1000): Promise<Exercise[]> {
  const exerciseCollection = getCollection();
  return exerciseCollection.find({ chatId }).sort({ createdAt: -1 }).limit(limit).toArray();
}
