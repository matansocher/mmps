import { z } from 'zod';
import { deleteCalendarContactByEmail, findCalendarContactsByNames, getAllCalendarContacts, normalizeContactValue, upsertCalendarContact } from '@shared/calendar-contacts';

const emailSchema = z.string().email();

// Each attendee is an email or a saved contact's name; names become their saved email
export async function resolveAttendees(attendees: string[] | undefined): Promise<string[] | undefined> {
  if (!attendees?.length) return attendees;

  const trimmed = attendees.map((attendee) => attendee.trim());
  const emails = trimmed.filter((attendee) => emailSchema.safeParse(attendee).success);
  const names = trimmed.filter((attendee) => !emails.includes(attendee));
  const contacts = names.length ? await findCalendarContactsByNames(names) : [];

  const unknown = names.filter((name) => !contacts.some((contact) => contact.names.includes(normalizeContactValue(name))));
  if (unknown.length) {
    throw new Error(`No saved contact named ${unknown.map((name) => `"${name}"`).join(', ')}. Ask the user for their email address (and offer to save it with add_contact). Never invent an email.`);
  }

  return [...new Set([...emails, ...contacts.map(({ email }) => email)])];
}

export async function addContact(email: string | undefined, names: readonly string[] | undefined) {
  const cleanNames = (names ?? []).map(normalizeContactValue).filter(Boolean);
  if (!email || !cleanNames.length) {
    throw new Error('contactEmail and at least one name in contactNames are required to add a contact');
  }

  const taken = (await findCalendarContactsByNames(cleanNames)).filter((contact) => contact.email !== normalizeContactValue(email));
  if (taken.length) {
    const clashes = taken.map((contact) => `${contact.names.filter((name) => cleanNames.includes(name)).join(', ')} (${contact.email})`);
    throw new Error(`These names already belong to another contact: ${clashes.join('; ')}. Ask the user which person each name should mean.`);
  }

  await upsertCalendarContact(email, cleanNames);
  return { message: `✅ Saved ${normalizeContactValue(email)} as ${cleanNames.map((name) => `"${name}"`).join(' / ')}` };
}

export async function listContacts() {
  const contacts = await getAllCalendarContacts();
  return { contacts: contacts.map(({ names, email }) => ({ names, email })) };
}

export async function removeContact(email: string | undefined) {
  if (!email) {
    throw new Error('contactEmail is required to remove a contact (call list_contacts first to find it)');
  }
  const deleted = await deleteCalendarContactByEmail(email);
  if (!deleted) {
    throw new Error(`No saved contact with the email ${email}`);
  }
  return { message: `🗑️ Removed ${normalizeContactValue(email)} from the saved contacts` };
}
