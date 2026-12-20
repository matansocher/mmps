import type { ObjectId } from 'mongodb';
import type { z } from 'zod';

export type JobStatus = 'pending' | 'running' | 'done' | 'dead';

export type Job = {
  readonly _id: ObjectId;
  readonly type: string;
  readonly payload: unknown;
  readonly status: JobStatus;
  readonly attempts: number; // goes up on every claim, so it also identifies who holds the job
  readonly maxAttempts: number;
  readonly runAt: Date; // pending: when to run. running: when the claim expires and the job can be taken again
  readonly createdAt: Date;
  readonly dedupeKey?: string;
  readonly lastError?: string;
  readonly finishedAt?: Date;
};

export type JobDefinition<S extends z.ZodTypeAny> = {
  readonly type: string;
  readonly schema: S;
  readonly maxAttempts?: number;
};

export type EnqueueOptions = {
  readonly runAt?: Date;
  readonly dedupeKey?: string; // a second job with the same key is ignored
};

export type JobHandler<T> = {
  readonly run: (payload: T, job: Job) => Promise<void>;
  readonly onDead?: (payload: T, job: Job) => Promise<void>; // called when no attempts are left, and again if it fails, so it must be safe to repeat
};
