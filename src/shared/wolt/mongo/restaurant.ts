import { getMongoCollection } from '@core/mongo';
import type { KnownRestaurant, WoltRestaurant } from '../types';
import { DB_NAME } from './constants';

type RestaurantDocument = Omit<WoltRestaurant, 'id' | 'isOnline' | 'isMissing'> & {
  readonly _id: string; // Wolt venue id
  readonly lastSeenAt: Date;
};

const getCollection = () => getMongoCollection<RestaurantDocument>(DB_NAME, 'Restaurant');

export async function ensureRestaurantIndexes(retentionSeconds: number): Promise<void> {
  await getCollection().createIndex({ lastSeenAt: 1 }, { expireAfterSeconds: retentionSeconds });
}

// availability is not stored, so restaurants load as missing until Wolt lists them again
export async function getKnownRestaurants(): Promise<KnownRestaurant[]> {
  const documents = await getCollection().find().toArray();
  return documents.map(({ _id, lastSeenAt, ...details }) => ({ restaurant: { ...details, id: _id, isOnline: false, isMissing: true }, lastSeenAt: lastSeenAt.getTime() }));
}

export async function saveKnownRestaurants(restaurants: ReadonlyArray<WoltRestaurant>, seenAt: Date): Promise<void> {
  if (!restaurants.length) return;
  const operations = restaurants.map(({ id, isOnline: _isOnline, isMissing: _isMissing, ...details }) => ({
    replaceOne: { filter: { _id: id }, replacement: { ...details, lastSeenAt: seenAt }, upsert: true },
  }));
  await getCollection().bulkWrite(operations, { ordered: false, ignoreUndefined: true });
}
