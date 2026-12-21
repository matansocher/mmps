import type { ObjectId } from 'mongodb';
import type { WhatsAppRecipient } from '@shared/whatsapp-outbox';

export type ReminderStatus = 'pending' | 'completed' | 'snoozed';

export type Reminder = {
  readonly _id: ObjectId;
  readonly chatId: number;
  readonly message: string;
  readonly dueDate: Date;
  readonly recipient?: WhatsAppRecipient; // whom the reminder is about writing to
  readonly status: ReminderStatus;
  readonly createdAt: Date;
  readonly completedAt?: Date;
  readonly snoozedUntil?: Date;
  readonly notifiedAt?: Date;
  readonly sendingAt?: Date; // a check claimed it and is sending it now
};

export type CreateReminderData = {
  readonly chatId: number;
  readonly message: string;
  readonly dueDate: Date;
  readonly recipient?: WhatsAppRecipient;
};

export type UpdateReminderData = {
  message?: string;
  dueDate?: Date;
  status?: ReminderStatus;
  completedAt?: Date;
  snoozedUntil?: Date;
  notifiedAt?: Date;
};
