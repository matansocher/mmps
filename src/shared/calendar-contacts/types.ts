import type { ObjectId } from 'mongodb';

export type CalendarContact = {
  readonly _id?: ObjectId;
  readonly names: readonly string[]; // lowercase names the user calls them by
  readonly email: string; // lowercase
  readonly createdAt: Date;
};
