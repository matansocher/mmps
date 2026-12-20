import { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { DB_NAME, EMAIL_EVENTS_COLLECTION } from './constants';
import type { EmailEvent, EmailEventStatus } from './types';

const RETENTION_SECONDS = 30 * 24 * 60 * 60;

const getCollection = () => getMongoCollection<EmailEvent>(DB_NAME, EMAIL_EVENTS_COLLECTION);

export async function ensureEmailEventIndexes(): Promise<void> {
  const collection = getCollection();
  await collection.createIndex({ emailId: 1 }, { unique: true });
  await collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });
}

export async function getScannedEmailIds(emailIds: ReadonlyArray<string>): Promise<Set<string>> {
  if (!emailIds.length) return new Set();
  const docs = await getCollection()
    .find({ emailId: { $in: [...emailIds] } }, { projection: { emailId: 1 } })
    .toArray();
  return new Set(docs.map((doc) => doc.emailId));
}

export async function markEmailsScanned(emailIds: ReadonlyArray<string>): Promise<void> {
  if (!emailIds.length) return;
  const scan = { status: 'none' as const, createdAt: new Date() };
  await getCollection().bulkWrite(emailIds.map((emailId) => ({ updateOne: { filter: { emailId }, update: { $setOnInsert: scan }, upsert: true } })));
}

export async function getEmailEventById(id: string): Promise<EmailEvent | null> {
  if (!ObjectId.isValid(id)) return null;
  return getCollection().findOne({ _id: new ObjectId(id) });
}

// Atomically moves a pending suggestion to processing so a double tap can't add the event twice.
export async function claimEmailEvent(id: string): Promise<EmailEvent | null> {
  if (!ObjectId.isValid(id)) return null;
  return getCollection().findOneAndUpdate({ _id: new ObjectId(id), status: 'pending' }, { $set: { status: 'processing' } }, { returnDocument: 'after' });
}

export async function resolveEmailEvent(id: string, status: EmailEventStatus, calendarEventId?: string): Promise<void> {
  const update = status === 'pending' ? { status } : { status, resolvedAt: new Date(), ...(calendarEventId ? { calendarEventId } : {}) };
  await getCollection().updateOne({ _id: new ObjectId(id) }, { $set: update });
}
