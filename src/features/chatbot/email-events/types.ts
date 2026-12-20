import type { ObjectId } from 'mongodb';

// none = scanned by the email digest. The others belong to single-event suggestions sent before the digest existed. processing = a button tap is being handled.
export type EmailEventStatus = 'none' | 'pending' | 'processing' | 'added' | 'dismissed';

export type EmailEventDetails = {
  readonly title: string;
  readonly date: string; // Format: "YYYY-MM-DD"
  readonly startTime: string | null; // Format: "HH:mm", null for an all-day event
  readonly endDate: string | null; // Format: "YYYY-MM-DD", null when it ends on `date`
  readonly endTime: string | null; // Format: "HH:mm"
  readonly location: string | null;
  readonly description: string | null;
};

export type EmailEvent = {
  readonly _id?: ObjectId;
  readonly emailId: string;
  readonly status: EmailEventStatus;
  readonly event?: EmailEventDetails;
  readonly calendarEventId?: string;
  readonly createdAt: Date;
  readonly resolvedAt?: Date;
};
