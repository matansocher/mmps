import { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import type { SavedPrompts } from './types';

const DB_NAME = 'Chatbot';
const RETENTION_SECONDS = 7 * 24 * 60 * 60;

const getCollection = () => getMongoCollection<SavedPrompts>(DB_NAME, 'SavedPrompts');

export async function ensureSavedPromptsIndexes(): Promise<void> {
  await getCollection().createIndex({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });
}

export async function savePrompts(chatId: number, prompts: readonly string[]): Promise<string> {
  const { insertedId } = await getCollection().insertOne({ _id: new ObjectId(), chatId, prompts, createdAt: new Date() });
  return insertedId.toString();
}

// Removes the record as it is read, so a double tap runs once.
export async function claimSavedPrompts(id: string, chatId: number): Promise<readonly string[] | null> {
  const saved = await getCollection().findOneAndDelete({ _id: new ObjectId(id), chatId });
  return saved?.prompts ?? null;
}
