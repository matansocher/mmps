import { ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { DB_NAME, EMAIL_CLEANUP_PROPOSALS_COLLECTION } from './constants';
import type { CleanupProposal, CleanupProposalStatus, SuspectedEmail } from './types';

const RETENTION_SECONDS = 30 * 24 * 60 * 60;

const getCollection = () => getMongoCollection<CleanupProposal>(DB_NAME, EMAIL_CLEANUP_PROPOSALS_COLLECTION);

export async function ensureCleanupProposalIndexes(): Promise<void> {
  const collection = getCollection();
  await collection.createIndex({ 'emails.id': 1 });
  await collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });
}

export async function createCleanupProposal(emails: ReadonlyArray<SuspectedEmail>): Promise<CleanupProposal> {
  const proposal: CleanupProposal = { _id: new ObjectId(), emails, status: 'pending', createdAt: new Date() };
  await getCollection().insertOne(proposal);
  return proposal;
}

export async function deleteCleanupProposal(id: ObjectId): Promise<void> {
  await getCollection().deleteOne({ _id: id });
}

// Proposal status keyed by Gmail ID. Emails that were never proposed are absent.
export async function getProposedEmailStatuses(emailIds: ReadonlyArray<string>): Promise<Map<string, CleanupProposalStatus>> {
  if (!emailIds.length) return new Map();
  const proposals = await getCollection()
    .find({ 'emails.id': { $in: [...emailIds] } })
    .toArray();
  return new Map(proposals.flatMap(({ emails, status }) => emails.map(({ id }) => [id, status] as const)));
}

// Atomic, so a double tap can only ever claim a proposal once.
export async function claimCleanupProposal(id: string, status: Extract<CleanupProposalStatus, 'processing' | 'kept'>): Promise<CleanupProposal | null> {
  return getCollection().findOneAndUpdate({ _id: new ObjectId(id), status: 'pending' }, { $set: { status } }, { returnDocument: 'after' });
}

export async function markCleanupProposalTrashed(id: ObjectId): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $set: { status: 'trashed' } });
}

// Reopens a proposal with only the emails that are still waiting to be trashed.
export async function reopenCleanupProposal(id: ObjectId, emails: ReadonlyArray<SuspectedEmail>): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $set: { status: 'pending', emails } });
}
