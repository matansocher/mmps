import { addHours } from 'date-fns';
import { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import type { WhatsAppDraft, WhatsAppDraftStatus } from '../types';
import { DB_NAME, DRAFTS_COLLECTION } from './constants';

const DRAFT_TTL_HOURS = 24;

const getCollection = () => getMongoCollection<WhatsAppDraft>(DB_NAME, DRAFTS_COLLECTION);

export async function ensureWhatsAppDraftIndexes(): Promise<void> {
  await getCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

export async function createWhatsAppDraft(data: Pick<WhatsAppDraft, 'recipient' | 'text'>): Promise<WhatsAppDraft> {
  const createdAt = new Date();
  const draft: WhatsAppDraft = { _id: new ObjectId(), ...data, status: 'pending', createdAt, expiresAt: addHours(createdAt, DRAFT_TTL_HOURS) };
  await getCollection().insertOne(draft);
  return draft;
}

export async function getPendingWhatsAppDraft(id: string): Promise<WhatsAppDraft | null> {
  return getCollection().findOne({ _id: new ObjectId(id), status: 'pending', expiresAt: { $gt: new Date() } });
}

// Atomic, so a double tap can only ever claim a draft once.
export async function claimWhatsAppDraft(id: string, status: Extract<WhatsAppDraftStatus, 'sending' | 'cancelled'>): Promise<WhatsAppDraft | null> {
  return getCollection().findOneAndUpdate({ _id: new ObjectId(id), status: 'pending', expiresAt: { $gt: new Date() } }, { $set: { status } }, { returnDocument: 'after' });
}

export async function setWhatsAppDraftStatus(id: ObjectId, status: WhatsAppDraftStatus): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $set: { status } });
}
