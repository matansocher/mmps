import { randomBytes } from 'node:crypto';
import { getMongoCollection } from '@core/mongo';
import { USAGE_DB_NAME } from '../usage/constants';
import type { PriceRates } from '../utils';
import type { StoredModelPrice } from './types';

const getCollection = () => getMongoCollection<StoredModelPrice>(USAGE_DB_NAME, 'model-prices');

// Adds only the models that aren't stored yet, so it never overwrites an updated price.
export async function seedModelPrices(prices: Readonly<Record<string, PriceRates>>): Promise<void> {
  const updatedAt = new Date();
  await getCollection().bulkWrite(Object.entries(prices).map(([model, rates]) => ({ updateOne: { filter: { _id: model }, update: { $setOnInsert: { rates, updatedAt } }, upsert: true } })));
}

export async function getModelPrices(): Promise<StoredModelPrice[]> {
  return getCollection().find().toArray();
}

export async function saveModelPrice(model: string, rates: PriceRates): Promise<void> {
  await getCollection().updateOne({ _id: model }, { $set: { rates, updatedAt: new Date() }, $unset: { pending: '' } }, { upsert: true });
}

// Returns the id that the approval buttons refer to.
export async function savePendingModelPrice(model: string, rates: PriceRates): Promise<string> {
  const id = randomBytes(8).toString('hex');
  await getCollection().updateOne({ _id: model }, { $set: { pending: { id, rates } } });
  return id;
}

export async function clearPendingModelPrices(): Promise<void> {
  await getCollection().updateMany({ pending: { $exists: true } }, { $unset: { pending: '' } });
}

// Both are atomic, so a double tap can only resolve a pending price once. They return null when it is no longer pending.
export async function approvePendingModelPrice(id: string): Promise<StoredModelPrice | null> {
  return getCollection().findOneAndUpdate({ 'pending.id': id }, [{ $set: { rates: '$pending.rates', updatedAt: '$$NOW' } }, { $unset: 'pending' }], { returnDocument: 'after' });
}

export async function dismissPendingModelPrice(id: string): Promise<StoredModelPrice | null> {
  return getCollection().findOneAndUpdate({ 'pending.id': id }, { $unset: { pending: '' } }, { returnDocument: 'after' });
}
