import { env } from 'node:process';
import { z } from 'zod';

// International format without "+", e.g. 972501234567
const phoneSchema = z.string().regex(/^[1-9]\d{7,14}$/);
const contactsSchema = z.record(phoneSchema, z.string().trim().min(1)).refine((contacts) => Object.keys(contacts).length > 0);

export type StickersConfig = {
  // Names shown in "%" stats instead of phone numbers. New stickers are broadcast to these phones.
  readonly contacts: Readonly<Record<string, string>>;
  // Left out of "%" stats, and neither publishes nor receives broadcasts.
  readonly ownerPhone: string;
};

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

// Errors never include the value or the parser's own message, which can quote phone numbers.
function getContacts(): Record<string, string> {
  const raw = env.STICKERS_CONTACTS?.trim();
  if (!raw) throw new Error('STICKERS_CONTACTS is not configured');
  const { success, data } = contactsSchema.safeParse(parseJson(raw));
  if (!success) throw new Error('STICKERS_CONTACTS must be a non-empty JSON object of phone (digits only, with country code) to name');
  return data;
}

function getOwnerPhone(): string {
  const raw = env.STICKERS_OWNER_PHONE?.trim();
  if (!raw) throw new Error('STICKERS_OWNER_PHONE is not configured');
  const { success, data } = phoneSchema.safeParse(raw);
  if (!success) throw new Error('STICKERS_OWNER_PHONE must be digits only, with country code');
  return data;
}

// Read on use, not at import: .env is loaded after this module is evaluated, and a bad value must not crash the app.
export function getStickersConfig(): StickersConfig {
  return { contacts: getContacts(), ownerPhone: getOwnerPhone() };
}
