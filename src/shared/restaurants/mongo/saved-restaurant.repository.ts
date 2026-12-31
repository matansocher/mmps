import type { BulkWriteResult, DeleteResult } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import type { SavedRestaurant, SaveRestaurantData } from '../types';
import { DB_NAME } from './constants';

function getCollection() {
  return getMongoCollection<SavedRestaurant>(DB_NAME, 'SavedRestaurant');
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function getSavedRestaurant(names: readonly string[]): Promise<SavedRestaurant | null> {
  return getCollection().findOne({ name: { $in: names.map(normalizeName) } });
}

export async function saveRestaurant(names: readonly string[], data: SaveRestaurantData): Promise<BulkWriteResult> {
  return getCollection().bulkWrite(names.map((name) => ({ updateOne: { filter: { name: normalizeName(name) }, update: { $set: { ...data, updatedAt: new Date() } }, upsert: true } })));
}

export async function removeSavedRestaurant(names: readonly string[]): Promise<DeleteResult> {
  return getCollection().deleteMany({ name: { $in: names.map(normalizeName) } });
}
