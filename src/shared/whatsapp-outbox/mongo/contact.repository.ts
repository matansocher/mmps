import { getMongoCollection } from '@core/mongo';
import type { WhatsAppContactUpdate } from '@services/whatsapp/types';
import type { WhatsAppContact, WhatsAppRecipient } from '../types';
import { nameTokens, pickNameMatches } from '../utils';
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

// $max, because messages can arrive late and out of order.
export async function recordWhatsAppActivity(chatId: string, sentAt: Date, fromOwner: boolean): Promise<void> {
  await getCollection().updateOne({ _id: chatId }, { $max: { lastMessageAt: sentAt, ...(fromOwner && { ownerWroteAt: sentAt }) }, $setOnInsert: { updatedAt: new Date() } }, { upsert: true });
}

export type RecentChatsFilter = { readonly kind?: WhatsAppRecipient['kind']; readonly ownerWrote?: boolean; readonly limit: number };

export async function getRecentWhatsAppChats({ kind, ownerWrote, limit }: RecentChatsFilter): Promise<WhatsAppContact[]> {
  const sortField = ownerWrote ? 'ownerWroteAt' : 'lastMessageAt';
  const isGroup = /@g\.us$/;
  return getCollection()
    .find({ [sortField]: { $exists: true }, ...(kind && { _id: kind === 'group' ? isGroup : { $not: isGroup } }) })
    .sort({ [sortField]: -1 })
    .limit(limit)
    .toArray();
}

export async function getWhatsAppChatsWithSettings(): Promise<WhatsAppContact[]> {
  return getCollection()
    .find({ $or: [{ suggestMessages: true }, { transcribeVoice: true }] })
    .sort({ savedName: 1, pushName: 1 })
    .toArray();
}

export async function getWhatsAppContact(chatId: string): Promise<WhatsAppContact | null> {
  return getCollection().findOne({ _id: chatId });
}

// People saved in the owner's address book under any of these names. Self-chosen names are ignored, since anyone can pick one.
export async function findSavedPeople(names: string[]): Promise<WhatsAppContact[]> {
  const firstTokens = names.flatMap((name) => nameTokens(name).slice(0, 1));
  if (!firstTokens.length) return [];
  const contacts = await getCollection()
    .find({ _id: { $not: /@g\.us$/ }, savedName: { $regex: firstTokens.join('|'), $options: 'i' }, suggestMessages: true })
    .sort({ updatedAt: -1 })
    .toArray();
  return pickNameMatches(contacts, names);
}

export async function setWhatsAppSuggestions(chatId: string, suggestMessages: boolean): Promise<void> {
  await getCollection().updateOne({ _id: chatId }, { $set: { suggestMessages } });
}

export async function setWhatsAppVoiceTranscription(chatId: string, transcribeVoice: boolean): Promise<void> {
  await getCollection().updateOne({ _id: chatId }, { $set: { transcribeVoice } });
}
