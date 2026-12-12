import { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import type { PersonFact } from '../types';
import { DB_NAME, PERSON_FACTS_COLLECTION } from './constants';

const getCollection = () => getMongoCollection<PersonFact>(DB_NAME, PERSON_FACTS_COLLECTION);

export async function ensurePersonFactIndexes(): Promise<void> {
  await getCollection().createIndex({ chatId: 1, createdAt: 1 });
}

// An upsert, so a double tap saves it once.
export async function savePersonFact({ chatId, name, fact }: Pick<PersonFact, 'chatId' | 'name' | 'fact'>): Promise<void> {
  await getCollection().updateOne({ chatId, fact }, { $setOnInsert: { name, createdAt: new Date() } }, { upsert: true });
}

// Facts about the given people, or about everyone.
export async function getPersonFacts(chatIds?: readonly string[]): Promise<PersonFact[]> {
  return getCollection()
    .find(chatIds ? { chatId: { $in: [...chatIds] } } : {})
    .sort({ chatId: 1, createdAt: 1 })
    .toArray();
}

export async function deletePersonFact(id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const { deletedCount } = await getCollection().deleteOne({ _id: new ObjectId(id) });
  return deletedCount > 0;
}
