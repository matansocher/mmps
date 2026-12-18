import { MongoServerError, ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { DB_NAME, SMS_MESSAGES_COLLECTION } from './constants';
import type { CreateSmsMessageData, SmsMessage, SmsStatus } from './types';

const RETENTION_SECONDS = 30 * 24 * 60 * 60;
const DUPLICATE_KEY_ERROR_CODE = 11000;

const getCollection = () => getMongoCollection<SmsMessage>(DB_NAME, SMS_MESSAGES_COLLECTION);

export async function ensureSmsIndexes(): Promise<void> {
  const collection = getCollection();
  await collection.createIndex({ hash: 1 }, { unique: true });
  await collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });
}

export async function isSmsSeen(hash: string): Promise<boolean> {
  return (await getCollection().countDocuments({ hash }, { limit: 1 })) > 0;
}

// Returns the new id, or null when the same SMS was already saved.
export async function saveSms(data: CreateSmsMessageData): Promise<string | null> {
  const _id = new ObjectId();
  try {
    await getCollection().insertOne({ ...data, _id, createdAt: new Date() });
    return _id.toHexString();
  } catch (err) {
    if (err instanceof MongoServerError && err.code === DUPLICATE_KEY_ERROR_CODE) return null;
    throw err;
  }
}

export async function setSmsMessageId(id: string, messageId: number): Promise<void> {
  await getCollection().updateOne({ _id: new ObjectId(id) }, { $set: { messageId } });
}

// Atomically moves a pending suggestion to processing so a double tap can't create two reminders.
export async function claimSms(id: string): Promise<SmsMessage | null> {
  if (!ObjectId.isValid(id)) return null;
  return getCollection().findOneAndUpdate({ _id: new ObjectId(id), status: 'pending' }, { $set: { status: 'processing' } }, { returnDocument: 'after' });
}

export async function resolveSms(id: string, status: SmsStatus, reminderId?: string): Promise<void> {
  const update = status === 'pending' ? { status } : { status, resolvedAt: new Date(), ...(reminderId ? { reminderId } : {}) };
  await getCollection().updateOne({ _id: new ObjectId(id) }, { $set: update });
}
