import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { createHash } from 'node:crypto';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getMongoCollection } from '@core/mongo';
import type { WhatsAppDigestMessage } from '@services/whatsapp/types';
import { MESSAGES_COLLECTION, recordWhatsAppActivity } from '@shared/whatsapp-outbox';
import { ACTIONS_COLLECTION, DB_NAME, type SecretaryAction } from '../secretary/mongo';
import { TRANSCRIPTION_HEADER } from '../secretary/secretary.config';
import type { BriefingPage } from './briefing';

export const RETENTION_DAYS = 7;
export const digestDay = (date: Date) => formatInTimeZone(date, DEFAULT_TIMEZONE, 'yyyy-MM-dd');
export const shiftDay = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const expiry = (day: string) => fromZonedTime(`${shiftDay(day, RETENTION_DAYS + 1)}T00:00:00`, DEFAULT_TIMEZONE);

type StoredMessage = WhatsAppDigestMessage & {
  readonly _id: string;
  readonly day: string;
  readonly digested?: boolean;
  readonly done: boolean;
  readonly expiresAt: Date;
  readonly voiceClaimed?: boolean;
};
export type DigestJob = {
  readonly _id: string;
  readonly expiresAt: Date;
  readonly state: 'idle' | 'building' | 'ready' | 'sending' | 'unknown' | 'accepted';
  readonly token?: string | null;
  readonly changedAt?: Date;
  readonly ids?: string[];
  readonly pages?: BriefingPage[];
  readonly page?: number;
  readonly sentParts: number;
  readonly hasIdea?: boolean; // one idea a day
  readonly telegramId?: number;
};
const transcripts = () => getMongoCollection<StoredMessage>(DB_NAME, MESSAGES_COLLECTION);
export type DigestView = {
  readonly _id: string;
  readonly day: string;
  readonly actions: BriefingPage['actions'];
  readonly recaps: string[];
  readonly messages?: BriefingPage['messages'];
  readonly followUps?: BriefingPage['followUps'];
  readonly facts?: BriefingPage['facts'];
  readonly idea?: BriefingPage['idea'];
  readonly expiresAt: Date;
  readonly claimed?: Record<string, boolean>;
};
export const digestViews = () => getMongoCollection<DigestView>(DB_NAME, 'WhatsAppDigestViews');
export const digestJobs = () => getMongoCollection<DigestJob>(DB_NAME, 'WhatsAppDailyDigest');
export const approvalActions = () => getMongoCollection<SecretaryAction & { readonly whatsAppExpiresAt?: Date }>(DB_NAME, ACTIONS_COLLECTION);

export async function ensureWhatsAppDigestIndexes(): Promise<void> {
  await Promise.all([
    transcripts().createIndex({ day: 1, done: 1, chatId: 1, sentAt: 1, _id: 1 }),
    transcripts().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    digestJobs().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    digestViews().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    approvalActions().createIndex({ whatsAppExpiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

const transcriptId = ({ chatId, messageId, fromOwner }: WhatsAppDigestMessage) =>
  createHash('sha256')
    .update(JSON.stringify([chatId, messageId, fromOwner]))
    .digest('hex');

export async function storeWhatsAppMessage(message: WhatsAppDigestMessage): Promise<void> {
  // The bot's own transcription is already stored with the voice note, and must not count as the owner's answer.
  if (message.fromOwner && message.text.startsWith(`${TRANSCRIPTION_HEADER}\n`)) return;
  const day = digestDay(message.sentAt);
  const _id = transcriptId(message);
  await transcripts().updateOne({ _id }, { $setOnInsert: { ...message, day, done: false, expiresAt: expiry(day) } }, { upsert: true });
  await recordWhatsAppActivity(message.contactId ?? message.chatId, message.sentAt, message.fromOwner);
}

// WhatsApp can deliver a message more than once, so only the first claim transcribes it.
export async function claimVoiceNote(message: WhatsAppDigestMessage): Promise<boolean> {
  const { modifiedCount } = await transcripts().updateOne({ _id: transcriptId(message), done: false, voiceClaimed: { $exists: false } }, { $set: { voiceClaimed: true } });
  return modifiedCount > 0;
}

export async function saveVoiceTranscript(message: WhatsAppDigestMessage, transcript: string): Promise<void> {
  await transcripts().updateOne({ _id: transcriptId(message), done: false }, { $set: { text: `[Voice note] ${transcript}` } });
}

export async function getOrStartDigest(day: string) {
  const current = await digestJobs().findOne({ _id: day });
  if (current) return current;
  if (!(await transcripts().findOne({ day, done: false, digested: { $ne: true } }, { projection: { _id: 1 } }))) return null;
  return digestJobs().findOneAndUpdate({ _id: day }, { $setOnInsert: { state: 'idle', expiresAt: expiry(day), sentParts: 0 } }, { upsert: true, returnDocument: 'after' });
}

// Each bounded plan carries exactly the input identities it acknowledges. Overflow and late arrivals
// remain pending for the next part of this day's digest, even if they have an earlier message time.
// Messages sent after until wait for the next run, or a busy chat would keep producing digests.
export async function readBatch(day: string, until: Date) {
  const result: StoredMessage[] = [];
  let size = 0;
  for await (const row of transcripts()
    .find({ day, done: false, digested: { $ne: true }, sentAt: { $lt: until } })
    .sort({ chatId: 1, sentAt: 1, _id: 1 })) {
    const next = row.text.length + row.sender.length + row.chatName.length + 64;
    if (result.length && size + next > 1_000_000) break;
    size += next;
    result.push(row);
  }
  return result;
}

// What previous digests of the day already covered in these chats, oldest first.
export async function getDigestedMessages(day: string, chatIds: string[]): Promise<WhatsAppDigestMessage[]> {
  return transcripts()
    .find({ day, done: false, digested: true, $or: [{ chatId: { $in: chatIds } }, { contactId: { $in: chatIds } }] })
    .sort({ sentAt: 1, _id: 1 })
    .toArray();
}

// Text of earlier days is already erased, so only today's chats can be read.
export async function getTodayDirectMessages(now: Date): Promise<WhatsAppDigestMessage[]> {
  return transcripts()
    .find({ day: digestDay(now), done: false, chatId: { $not: /@g\.us$/ } })
    .sort({ sentAt: 1, _id: 1 })
    .toArray();
}

export async function markBatchDigested(ids: string[]): Promise<void> {
  await transcripts().updateMany({ _id: { $in: ids } }, { $set: { digested: true } });
}

// Search and the reply suggestions read the whole day, so digested text is kept until the day is over.
export async function eraseDigestedBefore(day: string): Promise<void> {
  await transcripts().updateMany(
    { day: { $lt: day }, digested: true, done: false },
    { $set: { done: true }, $unset: { text: '', sender: '', chatName: '', chatId: '', contactId: '', messageId: '', fromOwner: '', sentAt: '' } },
  );
}
