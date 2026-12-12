import { getMongoCollection } from '@core/mongo';
import type { WhatsAppContactUpdate } from '@services/whatsapp/types';
import type { WhatsAppContact } from '../types';
import { CONTACTS_COLLECTION, DB_NAME } from './constants';

const MAX_RESULTS = 10;

const getCollection = () => getMongoCollection<WhatsAppContact>(DB_NAME, CONTACTS_COLLECTION);

export async function saveWhatsAppContacts(contacts: WhatsAppContactUpdate[]): Promise<void> {
  const updatedAt = new Date();
  await getCollection().bulkWrite(contacts.map(({ id, ...names }) => ({ updateOne: { filter: { _id: id }, update: { $set: { ...names, updatedAt } }, upsert: true } })));
}

export async function searchWhatsAppContacts(query: string): Promise<WhatsAppContact[]> {
  const name = { $regex: query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  return getCollection()
    .find({ $or: [{ savedName: name }, { pushName: name }] })
    .sort({ savedName: -1, updatedAt: -1 })
    .limit(MAX_RESULTS)
    .toArray();
}

export async function getWhatsAppContact(chatId: string): Promise<WhatsAppContact | null> {
  return getCollection().findOne({ _id: chatId });
}
