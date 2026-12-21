import type { z } from 'zod';
import { insertJob } from './job.repository';
import type { EnqueueOptions, JobDefinition } from './types';

const DEFAULT_MAX_ATTEMPTS = 3;

const listeners = new Set<() => void>();

// Lets the worker in this process react right away, instead of reading the database in a loop.
export function onJobEnqueued(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function enqueueJob<S extends z.ZodTypeAny>(definition: JobDefinition<S>, payload: z.infer<S>, { runAt, dedupeKey }: EnqueueOptions = {}): Promise<void> {
  const now = new Date();
  const inserted = await insertJob({
    type: definition.type,
    payload: definition.schema.parse(payload),
    status: 'pending',
    attempts: 0,
    maxAttempts: definition.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    runAt: runAt ?? now,
    createdAt: now,
    ...(dedupeKey ? { dedupeKey } : {}),
  });
  if (inserted) listeners.forEach((listener) => listener());
}
