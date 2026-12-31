import type { ObjectId } from 'mongodb';

// Who a nickname names: one entry per person, holding the spellings of that name, e.g. [['רן', 'Ran'], ['עידן', 'Idan']] for a group.
export type WhatsAppNickname = readonly (readonly string[])[];

export type WhatsAppContact = {
  readonly _id: string; // WhatsApp JID of a person or a group
  readonly savedName?: string; // the owner's address book name, or the group subject
  readonly pushName?: string; // the name the person chose for themselves
  readonly nicknames?: readonly WhatsAppNickname[]; // what the owner calls this person or group
  readonly suggestMessages?: boolean; // suggest writing in this chat; off until the owner turns it on
  readonly transcribeVoice?: boolean; // post transcriptions of voice notes in this chat
  readonly transcriptionStoppedInChat?: boolean; // someone in the chat turned transcription off by sending the stop phrase
  readonly transcriptionHintSent?: boolean; // the first transcript in the chat told everyone how to stop it
  readonly lastMessageAt?: Date; // newest message in the chat, from either side
  readonly ownerWroteAt?: Date; // newest message the owner sent in the chat
  readonly updatedAt: Date;
};

export type WhatsAppRecipient = {
  readonly chatId: string;
  readonly name: string;
  readonly kind: 'person' | 'group';
  readonly phone?: string;
};

// unknown = the send failed after it started, so the message may or may not have gone out
export type WhatsAppDraftStatus = 'pending' | 'sending' | 'sent' | 'cancelled' | 'unknown';

export type WhatsAppDraft = {
  readonly _id: ObjectId;
  readonly recipient: WhatsAppRecipient;
  readonly text: string;
  readonly status: WhatsAppDraftStatus;
  readonly createdAt: Date;
  readonly expiresAt: Date;
};

// A suggestion to write to someone. The owner writes the message.
export type WhatsAppNudge = {
  readonly _id: ObjectId;
  readonly recipient: WhatsAppRecipient;
  readonly about: string;
  readonly deadline?: Date; // start of the event it is about
  readonly handled: boolean;
  readonly expiresAt: Date;
};

export type WhatsAppFollowUp = {
  readonly _id: ObjectId;
  readonly recipient: WhatsAppRecipient;
  readonly event: string; // what the person has coming up
  readonly date: string; // Format: "YYYY-MM-DD", the day it happens
  readonly done: boolean;
  readonly expiresAt: Date;
};

export type PersonFact = {
  readonly _id: ObjectId;
  readonly chatId: string;
  readonly name: string;
  readonly fact: string;
  readonly createdAt: Date;
};
