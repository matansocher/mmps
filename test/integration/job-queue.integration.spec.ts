import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { getMongoCollection } from '@core/mongo';
import { enqueueJob, ensureJobIndexes, JOBS_COLLECTION, JOBS_DB_NAME, JobWorker } from '@core/queue';
import type { Job, JobHandler } from '@core/queue';
import { claimJob, completeJob, releaseJob } from '@core/queue/job.repository';
import { clearCollection, startMongoContainer, stopMongoContainer } from './helpers/mongo-container';

const testJob = { type: 'test', schema: z.object({ n: z.number() }), maxAttempts: 2 };
const FAST = { retryDelayMs: 20, maxIdleMs: 60_000 };

type Payload = z.infer<typeof testJob.schema>;

describe('job queue', () => {
  let workers: JobWorker[] = [];

  const jobs = () => getMongoCollection<Job>(JOBS_DB_NAME, JOBS_COLLECTION);
  const getJobs = () => jobs().find().toArray();

  function startWorker(handler: JobHandler<Payload>, options = {}): JobWorker {
    const worker = new JobWorker({ ...FAST, ...options }).register(testJob, handler);
    workers.push(worker);
    worker.start();
    return worker;
  }

  beforeAll(async () => {
    await startMongoContainer(JOBS_DB_NAME);
    await ensureJobIndexes();
  }, 120_000);

  afterEach(async () => {
    await Promise.all(workers.map((worker) => worker.stop()));
    workers = [];
    await clearCollection(JOBS_DB_NAME, JOBS_COLLECTION);
  });

  afterAll(async () => {
    await stopMongoContainer();
  });

  it('should run a new job right away, long before the next idle read', async () => {
    const run = vi.fn(async () => {});
    startWorker({ run });

    await enqueueJob(testJob, { n: 1 });

    await vi.waitFor(async () => expect((await getJobs())[0].status).toEqual('done'));
    expect(run).toHaveBeenCalledExactlyOnceWith({ n: 1 }, expect.objectContaining({ type: 'test', attempts: 1 }));
  });

  it('should hold a delayed job until it is due', async () => {
    const run = vi.fn(async () => {});
    startWorker({ run });
    const runAt = Date.now() + 400;

    await enqueueJob(testJob, { n: 1 }, { runAt: new Date(runAt) });

    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(Date.now()).toBeGreaterThanOrEqual(runAt);
  });

  it('should run a job that was enqueued before the worker started', async () => {
    await enqueueJob(testJob, { n: 1 });
    const run = vi.fn(async () => {});

    startWorker({ run });

    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  });

  it('should retry a failed job and then finish it', async () => {
    const run = vi.fn(async () => {}).mockRejectedValueOnce(new Error('boom'));
    startWorker({ run });

    await enqueueJob(testJob, { n: 1 });

    await vi.waitFor(async () => expect((await getJobs())[0]).toMatchObject({ status: 'done', attempts: 2, lastError: 'boom' }));
  });

  it('should bury a job that keeps failing and report it once', async () => {
    const run = vi.fn().mockRejectedValue(new Error('boom'));
    const onDead = vi.fn(async () => {});
    startWorker({ run, onDead });

    await enqueueJob(testJob, { n: 7 });

    await vi.waitFor(() => expect(onDead).toHaveBeenCalledTimes(1));
    expect(run).toHaveBeenCalledTimes(2);
    expect((await getJobs())[0]).toMatchObject({ status: 'dead', lastError: 'boom' });
  });

  it('should take over a job whose worker crashed, and ignore a late result from it', async () => {
    await enqueueJob(testJob, { n: 1 });
    const crashed = await claimJob(['test'], 50);
    let release = () => {};
    const run = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));

    startWorker({ run });
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    await completeJob(crashed!);

    expect((await getJobs())[0]).toMatchObject({ status: 'running', attempts: 2 });
    release();
    await vi.waitFor(async () => expect((await getJobs())[0].status).toEqual('done'));
  });

  it('should not run a job again when it crashed on every attempt', async () => {
    await enqueueJob(testJob, { n: 1 });
    await claimJob(['test'], 0);
    await claimJob(['test'], 0);
    const run = vi.fn(async () => {});
    const onDead = vi.fn(async () => {});

    startWorker({ run, onDead });

    await vi.waitFor(() => expect(onDead).toHaveBeenCalledTimes(1));
    expect(run).not.toHaveBeenCalled();
  });

  it('should keep the claim of a job that runs longer than the lease', async () => {
    const run = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 900)));
    startWorker({ run }, { leaseMs: 300 });
    startWorker({ run }, { leaseMs: 300, maxIdleMs: 50 });

    await enqueueJob(testJob, { n: 1 });

    await vi.waitFor(async () => expect((await getJobs())[0].status).toEqual('done'), { timeout: 3000 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('should run every job once with two workers, within the concurrency limit', async () => {
    const seen: number[] = [];
    let active = 0;
    let maxActive = 0;
    const run = async ({ n }: Payload) => {
      seen.push(n);
      maxActive = Math.max(maxActive, ++active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active--;
    };
    startWorker({ run }, { concurrency: 2 });
    startWorker({ run }, { concurrency: 2 });

    await Promise.all(Array.from({ length: 20 }, (_, n) => enqueueJob(testJob, { n })));

    await vi.waitFor(async () => expect(await jobs().countDocuments({ status: 'done' })).toEqual(20), { timeout: 5000 });
    expect(seen.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, n) => n));
    expect(maxActive).toBeLessThanOrEqual(4);
  });

  it('should release a claimed job without using up an attempt', async () => {
    await enqueueJob(testJob, { n: 1 });
    const job = await claimJob(['test'], 60_000);

    await releaseJob(job!);

    expect((await getJobs())[0]).toMatchObject({ status: 'pending', attempts: 0 });
    expect(await claimJob(['test'], 60_000)).toMatchObject({ attempts: 1 });
  });

  it('should ignore a second job with the same dedupe key', async () => {
    await enqueueJob(testJob, { n: 1 }, { dedupeKey: 'a' });
    await enqueueJob(testJob, { n: 2 }, { dedupeKey: 'a' });
    await enqueueJob(testJob, { n: 3 });
    await enqueueJob(testJob, { n: 4 });

    expect((await getJobs()).map(({ payload }) => payload)).toEqual([{ n: 1 }, { n: 3 }, { n: 4 }]);
  });

  it('should leave jobs of unknown types for a worker that knows them', async () => {
    await enqueueJob({ type: 'other', schema: z.object({}) }, {});
    startWorker({ run: vi.fn(async () => {}) });
    await enqueueJob(testJob, { n: 1 });

    await vi.waitFor(async () => expect(await jobs().countDocuments({ status: 'done' })).toEqual(1));
    expect(await jobs().findOne({ type: 'other' })).toMatchObject({ status: 'pending', attempts: 0 });
  });
});
