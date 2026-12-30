import { MongoServerError, ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { Subscription } from '../types';
import { DB_NAME } from './constants';

const getCollection = () => getMongoCollection<Subscription>(DB_NAME, 'Subscription');

// throws on database errors - an empty list would tell the user they have no alerts
export async function getActiveSubscriptions(chatId?: number): Promise<Subscription[]> {
  const subscriptionCollection = getCollection();
  const filter = { isActive: true, ...(chatId && { chatId }) };
  return subscriptionCollection.find(filter).toArray();
}

export async function getSubscriptionsByChatId(chatId: number): Promise<Subscription[]> {
  return getCollection().find({ chatId }).toArray();
}

export async function getSubscription(chatId: number, restaurant: string): Promise<Subscription | null> {
  const subscriptionCollection = getCollection();
  const filter = { chatId, restaurant, isActive: true };
  return subscriptionCollection.findOne(filter);
}

export async function getSubscriptionById(id: string): Promise<Subscription | null> {
  if (!ObjectId.isValid(id)) return null;
  return getCollection().findOne({ _id: new ObjectId(id) });
}

export async function addSubscription(chatId: number, restaurant: string, restaurantPhoto: string | undefined, restaurantId?: string, expiresAt?: Date) {
  const subscriptionCollection = getCollection();
  const subscription = {
    chatId,
    restaurant,
    restaurantId,
    restaurantPhoto,
    isActive: true,
    createdAt: new Date(),
    expiresAt,
  } as Subscription;
  try {
    return await subscriptionCollection.insertOne(subscription);
  } catch (err) {
    // the user already has an active subscription for this restaurant (e.g. a double-tapped button) - nothing to add
    if (err instanceof MongoServerError && err.code === 11000) return null;
    throw err;
  }
}

// archives this exact record only if it is still active - returns false when it was already archived (removed, alerted or expired)
export async function archiveSubscription(id: ObjectId, isSuccess: boolean): Promise<boolean> {
  const subscriptionCollection = getCollection();
  const filter = { _id: id, isActive: true };
  const updateObj = { $set: { isActive: false, isSuccess, finishedAt: new Date() } } as Partial<Subscription>;
  const result = await subscriptionCollection.updateOne(filter, updateObj);
  return result.modifiedCount === 1;
}

export async function getExpiredSubscriptions(subscriptionExpirationHours: number): Promise<Subscription[]> {
  const subscriptionCollection = getCollection();
  const now = new Date();
  const validLimitTimestamp = new Date(now.getTime() - subscriptionExpirationHours * 60 * 60 * 1000);
  // subscriptions created before expiresAt was stored fall back to the fixed expiration
  const filter = { isActive: true, $or: [{ expiresAt: { $lt: now } }, { expiresAt: null, createdAt: { $lt: validLimitTimestamp } }] };
  return subscriptionCollection.find(filter).toArray();
}

export async function getTopBy(topBy: 'restaurant' | 'chatId', since: Date): Promise<any[]> {
  const subscriptionCollection = getCollection();
  return subscriptionCollection.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: `$${topBy}`, count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }]).toArray();
}

const LEGACY_NAME_INDEX = 'chatId_1_restaurant_1';
// the legacy index or the whole collection may not exist yet
const MISSING_INDEX_CODES = [26, 27]; // NamespaceNotFound, IndexNotFound

// one active subscription per user and venue; archived ones are kept as history.
// keyed by venue id so same-name branches can be tracked separately - records from before ids were stored are skipped
export async function ensureSubscriptionIndexes(): Promise<void> {
  const collection = getCollection();
  await collection.dropIndex(LEGACY_NAME_INDEX).catch((err) => {
    if (!(err instanceof MongoServerError && MISSING_INDEX_CODES.includes(err.code as number))) throw err;
  });
  await collection.createIndex({ chatId: 1, restaurantId: 1 }, { unique: true, partialFilterExpression: { isActive: true, restaurantId: { $type: 'string' } } });
}
