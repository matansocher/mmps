import { type Contact, isJidGroup, isLidUser, isPnUser, jidNormalizedUser, type WAMessage } from 'baileys';
import type { WhatsAppContactUpdate } from './types';

type StoreContacts = (contacts: WhatsAppContactUpdate[]) => Promise<void>;

// A person can be known by phone number and by LID. Prefer the phone number so each has one entry.
export function personId(...ids: (string | null | undefined)[]): string | undefined {
  const id = ids.find((value) => isPnUser(value ?? undefined)) ?? ids.find((value) => isLidUser(value ?? undefined));
  return id ? jidNormalizedUser(id) : undefined;
}

export function contactUpdate({ id, lid, phoneNumber, name, notify, verifiedName }: Partial<Contact>): WhatsAppContactUpdate | undefined {
  const contactId = personId(phoneNumber, id, lid);
  const pushName = notify || verifiedName;
  if (!contactId || (!name && !pushName)) return;
  return { id: contactId, ...(name && { savedName: name }), ...(pushName && { pushName }) };
}

export function groupUpdate({ id, subject }: { readonly id?: string; readonly subject?: string }): WhatsAppContactUpdate | undefined {
  return id && subject && isJidGroup(id) ? { id, savedName: subject } : undefined;
}

export function messageSenderUpdate({ key, pushName }: WAMessage): WhatsAppContactUpdate | undefined {
  const id = personId(key.remoteJidAlt, key.remoteJid);
  return id && pushName && !key.fromMe ? { id, pushName } : undefined;
}

// Skips contacts that haven't changed since they were last stored by this process.
export function createContactRecorder(store: StoreContacts) {
  const stored = new Map<string, string>();
  return async (updates: (WhatsAppContactUpdate | undefined)[]): Promise<void> => {
    const changed = updates.filter((update): update is WhatsAppContactUpdate => {
      if (!update) return false;
      return (['savedName', 'pushName'] as const).some((field) => update[field] && stored.get(`${field}:${update.id}`) !== update[field]);
    });
    if (!changed.length) return;
    await store(changed);
    for (const update of changed) {
      if (update.savedName) stored.set(`savedName:${update.id}`, update.savedName);
      if (update.pushName) stored.set(`pushName:${update.id}`, update.pushName);
    }
  };
}
