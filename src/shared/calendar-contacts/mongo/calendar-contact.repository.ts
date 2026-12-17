import { getMongoCollection } from '@core/mongo';
import type { CalendarContact } from '../types';
import { CALENDAR_CONTACTS_COLLECTION, DB_NAME } from './constants';

const getCollection = () => getMongoCollection<CalendarContact>(DB_NAME, CALENDAR_CONTACTS_COLLECTION);

export function normalizeContactValue(value: string): string {
  return value.trim().toLowerCase();
}

export async function getAllCalendarContacts(): Promise<CalendarContact[]> {
  return getCollection().find({}).sort({ createdAt: 1 }).toArray();
}

// Exact match on a whole name, so "liran" never finds "ran"
export async function findCalendarContactsByNames(names: readonly string[]): Promise<CalendarContact[]> {
  return getCollection()
    .find({ names: { $in: names.map(normalizeContactValue) } })
    .toArray();
}

// Adds the names to the contact with this email, creating it when the email is new
export async function upsertCalendarContact(email: string, names: readonly string[]): Promise<void> {
  await getCollection().updateOne(
    { email: normalizeContactValue(email) },
    { $addToSet: { names: { $each: names.map(normalizeContactValue) } }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
}

export async function deleteCalendarContactByEmail(email: string): Promise<boolean> {
  const { deletedCount } = await getCollection().deleteOne({ email: normalizeContactValue(email) });
  return deletedCount > 0;
}
