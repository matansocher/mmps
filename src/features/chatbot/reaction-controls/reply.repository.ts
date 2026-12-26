import type { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';

const DB_NAME = 'Chatbot';
const RETENTION_SECONDS = 30 * 24 * 60 * 60;
const MAX_TEXT_CHARS = 4000;

type BotReply = {
  readonly _id?: ObjectId;
  readonly chatId: number;
  readonly messageId: number;
  readonly text: string;
  readonly createdAt: Date;
};

const getCollection = () => getMongoCollection<BotReply>(DB_NAME, 'BotReplies');

export async function ensureBotReplyIndexes(): Promise<void> {
  const collection = getCollection();
  await collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });
  await collection.createIndex({ chatId: 1, messageId: 1 });
}

// Telegram reports a reaction with only the message id, so the text is kept to know what it was about.
export async function saveBotReply(chatId: number, messageId: number, text: string): Promise<void> {
  await getCollection().insertOne({ chatId, messageId, text: text.slice(0, MAX_TEXT_CHARS), createdAt: new Date() });
}

export async function getBotReplyText(chatId: number, messageId: number): Promise<string | null> {
  const reply = await getCollection().findOne({ chatId, messageId });
  return reply?.text ?? null;
}
