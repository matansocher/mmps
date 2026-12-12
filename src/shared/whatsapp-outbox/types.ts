import type { ObjectId } from 'mongodb';

export type WhatsAppContact = {
  readonly _id: string; // WhatsApp JID of a person or a group
  readonly savedName?: string; // the owner's address book name, or the group subject
  readonly pushName?: string; // the name the person chose for themselves
  readonly muted?: boolean; // never suggest messages to this contact
  readonly transcribeVoice?: boolean; // post transcriptions of voice notes in this chat
  readonly repliesCheckedUntil?: Date; // newest message already considered for a reply suggestion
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
