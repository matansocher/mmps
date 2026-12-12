import { addDays } from 'date-fns';
import type { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import type { WhatsAppFollowUp } from '../types';
import { DB_NAME, FOLLOW_UPS_COLLECTION } from './constants';

const KEEP_DAYS = 7;

const getCollection = () => getMongoCollection<WhatsAppFollowUp>(DB_NAME, FOLLOW_UPS_COLLECTION);

export async function ensureWhatsAppFollowUpIndexes(): Promise<void> {
  await getCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

// An upsert, so a double tap saves it once.
export async function saveWhatsAppFollowUp({ recipient, event, date }: Pick<WhatsAppFollowUp, 'recipient' | 'event' | 'date'>): Promise<void> {
  await getCollection().updateOne({ 'recipient.chatId': recipient.chatId, date }, { $setOnInsert: { recipient, event, done: false, expiresAt: addDays(new Date(date), KEEP_DAYS) } }, { upsert: true });
}

export async function hasWhatsAppFollowUp(chatId: string, date: string): Promise<boolean> {
  return Boolean(await getCollection().findOne({ 'recipient.chatId': chatId, date }, { projection: { _id: 1 } }));
}

export async function getDueWhatsAppFollowUps(fromDate: string, toDate: string): Promise<WhatsAppFollowUp[]> {
  return getCollection()
    .find({ done: false, date: { $gte: fromDate, $lte: toDate } })
    .sort({ date: 1 })
    .toArray();
}

export async function claimWhatsAppFollowUp(id: ObjectId): Promise<boolean> {
  const { modifiedCount } = await getCollection().updateOne({ _id: id, done: false }, { $set: { done: true } });
  return modifiedCount > 0;
}
