import { getMongoCollection } from '@core/mongo';
import type { WhatsAppContactUpdate } from '@services/whatsapp/types';
import type { WhatsAppContact, WhatsAppNickname, WhatsAppRecipient } from '../types';
import { isPartOfNickname, isSameNickname, nameTokens, pickNameMatches, pickWholeNames, toNamePattern } from '../utils';
import { CONTACTS_COLLECTION, DB_NAME } from './constants';

const MAX_RESULTS = 10;

const getCollection = () => getMongoCollection<WhatsAppContact>(DB_NAME, CONTACTS_COLLECTION);

const hasNickname = ({ nicknames }: WhatsAppContact, nickname: WhatsAppNickname) => nicknames?.some((saved) => isSameNickname(saved, nickname)) ?? false;

export async function saveWhatsAppContacts(contacts: WhatsAppContactUpdate[]): Promise<void> {
  const updatedAt = new Date();
  await getCollection().bulkWrite(contacts.map(({ id, ...names }) => ({ updateOne: { filter: { _id: id }, update: { $set: { ...names, updatedAt } }, upsert: true } })));
}

// The names are spellings of one name. A nickname the owner saved is their explicit choice, so it wins over similar names.
export async function searchWhatsAppContacts(names: string[]): Promise<WhatsAppContact[]> {
  const nicknamed = await getWhatsAppContactsWithNicknames();
  const chosen = nicknamed.find((contact) => hasNickname(contact, [names]));
  if (chosen) return [chosen];

  const name = { $regex: toNamePattern(names), $options: 'i' };
  const partial = nicknamed.filter((contact) => isPartOfNickname(contact, names));
  const partialIds = partial.map(({ _id }) => _id);
  const contacts = await getCollection()
    .find({ $or: [{ savedName: name }, { pushName: name }], _id: { $nin: partialIds } })
    .sort({ savedName: -1, updatedAt: -1 })
    .toArray();
  const whole = [...partial, ...pickWholeNames(contacts, names)];
  return (whole.length ? whole : contacts).slice(0, MAX_RESULTS);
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

export async function getWhatsAppContactsWithNicknames(): Promise<WhatsAppContact[]> {
  return getCollection()
    .find({ 'nicknames.0': { $exists: true } })
    .sort({ savedName: 1 })
    .toArray();
}

export async function findWhatsAppContactByNickname(nickname: WhatsAppNickname): Promise<WhatsAppContact | undefined> {
  return (await getWhatsAppContactsWithNicknames()).find((contact) => hasNickname(contact, nickname));
}

// Returns whether the nickname was saved.
export async function removeWhatsAppNickname(nickname: WhatsAppNickname): Promise<boolean> {
  const contact = await findWhatsAppContactByNickname(nickname);
  if (!contact) return false;
  await getCollection().updateOne({ _id: contact._id }, { $set: { nicknames: contact.nicknames?.filter((saved) => !isSameNickname(saved, nickname)) } });
  return true;
}

// A nickname means one person or group, so saving it again moves it.
export async function saveWhatsAppNickname(chatId: string, nickname: WhatsAppNickname): Promise<void> {
  await removeWhatsAppNickname(nickname);
  await getCollection().updateOne({ _id: chatId }, { $push: { nicknames: nickname } });
}

export async function setWhatsAppSuggestions(chatId: string, suggestMessages: boolean): Promise<void> {
  await getCollection().updateOne({ _id: chatId }, { $set: { suggestMessages } });
}

// The owner's choice replaces one made from the chat.
export async function setWhatsAppVoiceTranscription(chatId: string, transcribeVoice: boolean): Promise<void> {
  await getCollection().updateOne({ _id: chatId }, { $set: { transcribeVoice }, $unset: { transcriptionStoppedInChat: '' } });
}

// Returns true only the first time for a chat, so the hint goes out once even when voice notes arrive together.
export async function claimWhatsAppTranscriptionHint(chatId: string): Promise<boolean> {
  const { modifiedCount } = await getCollection().updateOne({ _id: chatId, transcriptionHintSent: { $ne: true } }, { $set: { transcriptionHintSent: true } });
  return modifiedCount > 0;
}

// Only where it is on, so the stop phrase does nothing in other chats. Returns whether it changed.
export async function stopWhatsAppVoiceTranscriptionFromChat(chatId: string): Promise<boolean> {
  const { modifiedCount } = await getCollection().updateOne({ _id: chatId, transcribeVoice: true }, { $set: { transcribeVoice: false, transcriptionStoppedInChat: true } });
  return modifiedCount > 0;
}

// Others can only turn it back on where it was stopped from the chat, so nobody but the owner turns it on where the owner never did. Returns whether it changed.
export async function resumeWhatsAppVoiceTranscriptionFromChat(chatId: string, byOwner = false): Promise<boolean> {
  const filter = byOwner ? { _id: chatId, transcribeVoice: { $ne: true } } : { _id: chatId, transcriptionStoppedInChat: true };
  const { modifiedCount } = await getCollection().updateOne(filter, { $set: { transcribeVoice: true }, $unset: { transcriptionStoppedInChat: '' } });
  return modifiedCount > 0;
}
