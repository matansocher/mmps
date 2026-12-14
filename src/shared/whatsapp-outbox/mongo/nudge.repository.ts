import { addDays } from 'date-fns';
import { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import type { WhatsAppNudge } from '../types';
import { DB_NAME, NUDGES_COLLECTION } from './constants';

const KEEP_DAYS = 7;

const getCollection = () => getMongoCollection<WhatsAppNudge>(DB_NAME, NUDGES_COLLECTION);

export async function ensureWhatsAppNudgeIndexes(): Promise<void> {
  await getCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

export async function createWhatsAppNudge({ recipient, about, deadline }: Pick<WhatsAppNudge, 'recipient' | 'about' | 'deadline'>): Promise<WhatsAppNudge> {
  const nudge: WhatsAppNudge = { _id: new ObjectId(), recipient, about, ...(deadline && { deadline }), handled: false, expiresAt: addDays(new Date(), KEEP_DAYS) };
  await getCollection().insertOne(nudge);
  return nudge;
}

export async function getOpenWhatsAppNudge(id: string): Promise<WhatsAppNudge | null> {
  return getCollection().findOne({ _id: new ObjectId(id), handled: false, expiresAt: { $gt: new Date() } });
}

// Atomic, so a double tap creates one reminder.
export async function claimWhatsAppNudge(id: ObjectId): Promise<boolean> {
  const { modifiedCount } = await getCollection().updateOne({ _id: id, handled: false }, { $set: { handled: true } });
  return modifiedCount > 0;
}

export async function releaseWhatsAppNudge(id: ObjectId): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $set: { handled: false } });
}
