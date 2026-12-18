import type { ObjectId } from 'mongodb';

export type IncomingSms = {
  readonly sender: string;
  readonly body: string;
  readonly receivedAt: Date;
};

export type SmsCategory = 'spam' | 'advertisement' | 'actionable' | 'info';

// none = nothing to suggest. processing = a button tap is being handled.
export type SmsStatus = 'none' | 'pending' | 'processing' | 'reminded' | 'dismissed';

export type SmsReminderSuggestion = {
  readonly text: string;
  readonly dueDate: Date;
};

export type SmsMessage = {
  readonly _id?: ObjectId;
  readonly hash: string;
  readonly sender: string;
  readonly summary: string;
  readonly category: SmsCategory;
  readonly spamProbability: number;
  readonly status: SmsStatus;
  readonly suggestion?: SmsReminderSuggestion;
  readonly messageId?: number;
  readonly reminderId?: string;
  readonly receivedAt: Date;
  readonly createdAt: Date;
  readonly resolvedAt?: Date;
};

export type CreateSmsMessageData = Omit<SmsMessage, '_id' | 'createdAt' | 'messageId' | 'reminderId' | 'resolvedAt'>;
