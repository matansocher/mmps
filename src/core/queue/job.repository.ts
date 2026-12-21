import type { Collection } from 'mongodb';
import { isProd } from '@core/config';
import { getMongoCollection } from '@core/mongo';
import type { Job } from './types';

export const JOBS_DB_NAME = 'Jobs';
// Local runs can share the production database, and must not take its jobs.
export const JOBS_COLLECTION = isProd ? 'Job' : 'JobDev';

const FINISHED_JOB_TTL_SECONDS = 14 * 24 * 60 * 60;
const DUPLICATE_KEY_CODE = 11000;

function getCollection(): Collection<Job> {
  return getMongoCollection<Job>(JOBS_DB_NAME, JOBS_COLLECTION);
}

// A running job is waiting too: it is taken again if its claim expires, e.g. after a crash.
function waitingJobs(types: string[]) {
  return { status: { $in: ['pending' as const, 'running' as const] }, type: { $in: types } };
}

// Only the latest claim may change a job, so a worker whose claim expired can't overwrite the new one.
function claimedJob({ _id, attempts }: Job) {
  return { _id, attempts, status: 'running' as const };
}

export async function ensureJobIndexes(): Promise<void> {
  const collection = getCollection();
  await Promise.all([
    collection.createIndex({ status: 1, runAt: 1 }),
    collection.createIndex({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $exists: true } } }),
    collection.createIndex({ finishedAt: 1 }, { expireAfterSeconds: FINISHED_JOB_TTL_SECONDS }),
  ]);
}

// Returns false when a job with the same dedupeKey already exists.
export async function insertJob(job: Omit<Job, '_id'>): Promise<boolean> {
  try {
    await getCollection().insertOne(job as Job);
    return true;
  } catch (err) {
    if ((err as { code?: number })?.code === DUPLICATE_KEY_CODE) return false;
    throw err;
  }
}

export async function getNextRunAt(types: string[]): Promise<Date | null> {
  const next = await getCollection().findOne(waitingJobs(types), { sort: { runAt: 1 }, projection: { runAt: 1 } });
  return next?.runAt ?? null;
}

export async function claimJob(types: string[], leaseMs: number): Promise<Job | null> {
  const now = Date.now();
  return getCollection().findOneAndUpdate(
    { ...waitingJobs(types), runAt: { $lte: new Date(now) } },
    { $set: { status: 'running', runAt: new Date(now + leaseMs) }, $inc: { attempts: 1 } },
    { sort: { runAt: 1 }, returnDocument: 'after' },
  );
}

export async function extendClaim(job: Job, leaseMs: number): Promise<void> {
  await getCollection().updateOne(claimedJob(job), { $set: { runAt: new Date(Date.now() + leaseMs) } });
}

export async function completeJob(job: Job): Promise<void> {
  await getCollection().updateOne(claimedJob(job), { $set: { status: 'done', finishedAt: new Date() } });
}

// Puts back a job that was claimed but never ran, without using up an attempt.
export async function releaseJob(job: Job): Promise<void> {
  await getCollection().updateOne(claimedJob(job), { $set: { status: 'pending', runAt: new Date() }, $inc: { attempts: -1 } });
}

export async function retryJob(job: Job, runAt: Date, lastError: string): Promise<void> {
  await getCollection().updateOne(claimedJob(job), { $set: { status: 'pending', runAt, lastError } });
}

export async function buryJob(job: Job, lastError: string): Promise<void> {
  await getCollection().updateOne(claimedJob(job), { $set: { status: 'dead', finishedAt: new Date(), lastError } });
}
