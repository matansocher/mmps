import { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { DB_NAME, EMAIL_DIGESTS_COLLECTION } from './constants';
import type { ClaimKey, DigestItem, EmailDigest } from './types';

const RETENTION_SECONDS = 30 * 24 * 60 * 60;

const getCollection = () => getMongoCollection<EmailDigest>(DB_NAME, EMAIL_DIGESTS_COLLECTION);

export async function ensureEmailDigestIndexes(): Promise<void> {
  await getCollection().createIndex({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });
}

export async function createEmailDigest(items: ReadonlyArray<DigestItem>): Promise<EmailDigest> {
  const digest: EmailDigest = { _id: new ObjectId(), items, createdAt: new Date() };
  await getCollection().insertOne(digest);
  return digest;
}

export async function deleteEmailDigest(id: ObjectId): Promise<void> {
  await getCollection().deleteOne({ _id: id });
}

export async function getEmailDigest(id: string): Promise<EmailDigest | null> {
  return getCollection().findOne({ _id: new ObjectId(id) });
}

export async function setEmailDigestMessageId(id: ObjectId, messageId: number): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $set: { messageId } });
}

// Atomic, so a double tap creates one event or reminder. Returns null if the action was already used.
export async function claimDigestAction(id: ObjectId, key: ClaimKey): Promise<EmailDigest | null> {
  return getCollection().findOneAndUpdate({ _id: id, [`claimed.${key}`]: { $exists: false } }, { $set: { [`claimed.${key}`]: true } }, { returnDocument: 'after' });
}

export async function releaseDigestAction(id: ObjectId, key: ClaimKey): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $unset: { [`claimed.${key}`]: '' } });
}
