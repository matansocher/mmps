import { addDays } from 'date-fns';
import { getMongoCollection } from '@core/mongo';
import { DB_NAME } from '../secretary/mongo';

const KEEP_DAYS = 90;
const MAX_IDEAS = 20;

type DislikedIdea = { readonly _id: string; readonly reason: string; readonly expiresAt: Date };

const getCollection = () => getMongoCollection<DislikedIdea>(DB_NAME, 'WhatsAppDislikedIdeas');

export async function ensureIdeaIndexes(): Promise<void> {
  await getCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

// Keyed by the digest that showed the idea, so a double tap counts once.
export async function saveDislikedIdea(digestId: string, reason: string): Promise<void> {
  await getCollection().updateOne({ _id: digestId }, { $setOnInsert: { reason, expiresAt: addDays(new Date(), KEEP_DAYS) } }, { upsert: true });
}

export async function getDislikedIdeas(): Promise<string[]> {
  const ideas = await getCollection().find().sort({ expiresAt: -1 }).limit(MAX_IDEAS).toArray();
  return ideas.map(({ reason }) => reason);
}
