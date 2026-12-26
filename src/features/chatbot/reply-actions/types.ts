import type { ObjectId } from 'mongodb';

// Prompts behind the buttons of one message. A button carries only this record's id, since Telegram allows 64 bytes of data per button.
export type SavedPrompts = {
  readonly _id: ObjectId;
  readonly chatId: number;
  readonly prompts: readonly string[];
  readonly createdAt: Date;
};

// 'unreadable_file' never reaches the agent: the file could not be downloaded, transcribed or parsed.
export type FailureReason = 'timeout' | 'unreadable_file' | 'unknown';
