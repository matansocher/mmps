import type { ObjectId } from 'mongodb';

// processing = the delete button was tapped and the emails are being moved to trash.
export type CleanupProposalStatus = 'pending' | 'processing' | 'trashed' | 'kept';

export type SuspectedEmail = {
  readonly id: string;
  readonly from: string;
  readonly subject: string;
  readonly confidence: number;
};

export type CleanupProposal = {
  readonly _id: ObjectId;
  readonly emails: ReadonlyArray<SuspectedEmail>;
  readonly status: CleanupProposalStatus;
  readonly createdAt: Date;
};
