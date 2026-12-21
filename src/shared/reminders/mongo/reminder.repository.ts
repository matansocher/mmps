import { type Filter, type InsertOneResult, ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { scheduleReminderCheck } from '../schedule-reminder-check';
import type { CreateReminderData, Reminder, UpdateReminderData } from '../types';
import { DB_NAME } from './constants';

const getCollection = () => getMongoCollection<Reminder>(DB_NAME, 'Reminders');

export async function ensureReminderIndexes(): Promise<void> {
  const collection = getCollection();
  await collection.createIndex({ chatId: 1, dueDate: 1 });
  await collection.createIndex({ status: 1, dueDate: 1 });
}

export async function createReminder(data: CreateReminderData): Promise<InsertOneResult<Reminder>> {
  const remindersCollection = getCollection();
  const reminder: Omit<Reminder, '_id'> = {
    chatId: data.chatId,
    message: data.message,
    dueDate: data.dueDate,
    ...(data.recipient && { recipient: data.recipient }),
    status: 'pending',
    createdAt: new Date(),
  };

  const result = await remindersCollection.insertOne(reminder as Reminder);
  await scheduleReminderCheck(reminder.dueDate);
  return result;
}

export async function getDueReminders(): Promise<Reminder[]> {
  const remindersCollection = getCollection();
  const now = new Date();

  return remindersCollection
    .find({ status: 'pending', dueDate: { $lte: now }, notifiedAt: { $exists: false } })
    .sort({ dueDate: 1 })
    .toArray();
}

export async function getOpenRecipientReminders(): Promise<(Reminder & Required<Pick<Reminder, 'recipient'>>)[]> {
  return getCollection()
    .find<Reminder & Required<Pick<Reminder, 'recipient'>>>({ status: { $in: ['pending', 'snoozed'] }, recipient: { $exists: true } })
    .toArray();
}

// A claim older than this belongs to a check that stopped before it finished, e.g. on a restart, so the next check takes the reminder again.
const SEND_CLAIM_MS = 5 * 60_000;

// Claims a due reminder before it is sent, so two checks running at once never both send it.
export async function claimReminderForSending(id: string | ObjectId, chatId: number): Promise<boolean> {
  const now = new Date();
  const result = await getCollection().updateOne(
    { _id: new ObjectId(id), chatId, status: 'pending', notifiedAt: { $exists: false }, $or: [{ sendingAt: { $exists: false } }, { sendingAt: { $lte: new Date(now.getTime() - SEND_CLAIM_MS) } }] },
    { $set: { sendingAt: now } },
  );
  return result.modifiedCount > 0;
}

// Undoes claimReminderForSending() when sending failed, so the next check tries again.
export async function releaseReminderClaim(id: string | ObjectId, chatId: number): Promise<void> {
  await getCollection().updateOne({ _id: new ObjectId(id), chatId }, { $unset: { sendingAt: '' } });
}

export async function markReminderNotified(id: string | ObjectId, chatId: number): Promise<void> {
  await getCollection().updateOne({ _id: new ObjectId(id), chatId }, { $set: { notifiedAt: new Date() }, $unset: { sendingAt: '' } });
}

export async function getPendingRemindersDueOnOrBefore(chatId: number, before: Date): Promise<Reminder[]> {
  const remindersCollection = getCollection();
  return remindersCollection
    .find({ chatId, status: { $in: ['pending', 'snoozed'] }, dueDate: { $lte: before } })
    .sort({ dueDate: 1 })
    .toArray();
}

export async function getRemindersCompletedBetween(chatId: number, from: Date, to: Date): Promise<Reminder[]> {
  const remindersCollection = getCollection();
  return remindersCollection
    .find({ chatId, status: 'completed', completedAt: { $gte: from, $lt: to } })
    .sort({ completedAt: 1 })
    .toArray();
}

export async function getRemindersByUser(chatId: number, includeCompleted = false): Promise<Reminder[]> {
  const remindersCollection = getCollection();
  const query: Filter<Reminder> = includeCompleted ? { chatId } : { chatId, status: { $in: ['pending', 'snoozed'] } };

  return remindersCollection.find(query).sort({ dueDate: 1 }).toArray();
}

export async function getReminderById(id: string | ObjectId, chatId: number): Promise<Reminder | null> {
  const remindersCollection = getCollection();

  return remindersCollection.findOne({ _id: new ObjectId(id), chatId });
}

export async function updateReminderStatus(id: string | ObjectId, chatId: number, status: 'completed' | 'snoozed', timestamp?: Date): Promise<boolean> {
  const remindersCollection = getCollection();

  const update: UpdateReminderData = { status };

  if (status === 'completed') {
    update.completedAt = timestamp || new Date();
  } else if (status === 'snoozed' && timestamp) {
    update.snoozedUntil = timestamp;
  }

  const result = await remindersCollection.updateOne({ _id: new ObjectId(id), chatId }, { $set: update });
  if (result.modifiedCount > 0 && update.snoozedUntil) await scheduleReminderCheck(update.snoozedUntil);

  return result.modifiedCount > 0;
}

export async function updateReminder(id: string | ObjectId, chatId: number, updates: UpdateReminderData): Promise<boolean> {
  const remindersCollection = getCollection();

  const result = await remindersCollection.updateOne({ _id: new ObjectId(id), chatId }, { $set: updates });
  if (result.modifiedCount > 0 && updates.dueDate) await scheduleReminderCheck(updates.dueDate);

  return result.modifiedCount > 0;
}

export async function deleteReminder(id: string | ObjectId, chatId: number): Promise<boolean> {
  const remindersCollection = getCollection();

  const result = await remindersCollection.deleteOne({ _id: new ObjectId(id), chatId });
  return result.deletedCount > 0;
}

export async function getPendingReminderCount(chatId: number): Promise<number> {
  const remindersCollection = getCollection();

  return remindersCollection.countDocuments({ chatId, status: { $in: ['pending', 'snoozed'] } });
}

export async function reactivateSnoozedReminders(): Promise<number> {
  const remindersCollection = getCollection();
  const now = new Date();

  const result = await remindersCollection.updateMany({ status: 'snoozed', snoozedUntil: { $lte: now } }, { $set: { status: 'pending' }, $unset: { snoozedUntil: '', notifiedAt: '', sendingAt: '' } });

  return result.modifiedCount;
}
