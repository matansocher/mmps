import type { ObjectId } from 'mongodb';

export type User = {
  readonly _id?: ObjectId;
  readonly telegramUserId: number;
  readonly chatId: number;
  readonly firstName: string;
  readonly lastName: string | null;
  readonly username: string | null;
  readonly createdAt: Date;
};

export type UserDetails = Omit<User, '_id' | 'createdAt'>;

export type SaveUserResult = 'created' | 'updated';
