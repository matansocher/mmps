import { getMongoCollection } from '@core/mongo';
import { DB_NAME, EMAIL_SPAM_CHECKS_COLLECTION } from './constants';

// An email that passed the spam filter. Suspected ones are kept in the cleanup proposals.
type SpamCheck = {
  readonly _id: string; // Gmail message ID
  readonly createdAt: Date;
};

const RETENTION_SECONDS = 30 * 24 * 60 * 60;

const getCollection = () => getMongoCollection<SpamCheck>(DB_NAME, EMAIL_SPAM_CHECKS_COLLECTION);

export async function ensureSpamCheckIndexes(): Promise<void> {
  await getCollection().createIndex({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });
}

export async function getPassedEmailIds(emailIds: ReadonlyArray<string>): Promise<Set<string>> {
  if (!emailIds.length) return new Set();
  const checks = await getCollection()
    .find({ _id: { $in: [...emailIds] } })
    .toArray();
  return new Set(checks.map(({ _id }) => _id));
}

export async function markEmailsPassed(emailIds: ReadonlyArray<string>): Promise<void> {
  if (!emailIds.length) return;
  const createdAt = new Date();
  await getCollection().bulkWrite(emailIds.map((_id) => ({ updateOne: { filter: { _id }, update: { $setOnInsert: { createdAt } }, upsert: true } })));
}
