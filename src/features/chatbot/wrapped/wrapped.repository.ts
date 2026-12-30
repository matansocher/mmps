import { getMongoCollection } from '@core/mongo';
import type { WrappedDocument, WrappedExtras, WrappedExtrasDocument, WrappedStory } from './types';

const getCollection = () => getMongoCollection<WrappedDocument>('Chatbot', 'Wrapped');

const getId = (chatId: number, year: number) => `${chatId}:${year}`;

export async function getWrappedStory(chatId: number, year: number): Promise<WrappedStory | null> {
  const document = await getCollection().findOne({ _id: getId(chatId, year) });
  return document?.story ?? null;
}

export async function getWrappedExtras(chatId: number, year: number): Promise<WrappedExtras> {
  const extras = await getMongoCollection<WrappedExtrasDocument>('Chatbot', 'WrappedExtras').findOne({ _id: getId(chatId, year) }, { projection: { _id: 0 } });
  return extras ?? {};
}

export async function saveWrappedStory(chatId: number, story: WrappedStory): Promise<void> {
  await getCollection().updateOne({ _id: getId(chatId, story.year) }, { $set: { story, createdAt: new Date() } }, { upsert: true });
}
