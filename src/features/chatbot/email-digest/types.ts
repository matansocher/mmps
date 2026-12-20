import type { ObjectId } from 'mongodb';
import type { EmailEventDetails } from '../email-events';

export type EmailReminder = {
  readonly text: string;
  readonly dueAt: string | null; // Format: "YYYY-MM-DDTHH:mm" in Jerusalem time, null when the email suggests no time
};

export type DigestItem = {
  readonly emailId: string;
  readonly threadId: string;
  readonly from: string;
  readonly subject: string;
  readonly summary: string;
  readonly event?: EmailEventDetails;
  readonly reminder?: EmailReminder;
  readonly needsReply?: boolean;
};

export type DigestAction = 'event' | 'reminder' | 'reply';

export type ClaimKey = `${DigestAction}${number}`;

export type EmailDigest = {
  readonly _id: ObjectId;
  readonly items: ReadonlyArray<DigestItem>;
  readonly claimed?: Readonly<Partial<Record<ClaimKey, boolean>>>; // actions the owner already used, by action and item index
  readonly messageId?: number;
  readonly createdAt: Date;
};
