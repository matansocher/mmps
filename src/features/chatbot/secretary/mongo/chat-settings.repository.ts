import { getMongoCollection } from '@core/mongo';
import { CHAT_SETTINGS_COLLECTION, DB_NAME } from './constants';
import type { SecretaryChatSettings } from './types';

const getCollection = () => getMongoCollection<SecretaryChatSettings>(DB_NAME, CHAT_SETTINGS_COLLECTION);

export async function isTranscriptionOff(chatId: number): Promise<boolean> {
  const settings = await getCollection().findOne({ _id: chatId });
  return Boolean(settings?.transcriptionOff);
}

// Returns whether it changed.
export async function setTranscriptionOff(chatId: number, transcriptionOff: boolean): Promise<boolean> {
  const previous = await getCollection().findOneAndUpdate({ _id: chatId }, { $set: { transcriptionOff } }, { upsert: true, returnDocument: 'before' });
  return Boolean(previous?.transcriptionOff) !== transcriptionOff;
}

// Returns true only the first time for a chat, so the hint goes out once.
export async function claimTranscriptionHint(chatId: number): Promise<boolean> {
  const previous = await getCollection().findOneAndUpdate({ _id: chatId }, { $set: { transcriptionHintSent: true } }, { upsert: true, returnDocument: 'before' });
  return !previous?.transcriptionHintSent;
}
