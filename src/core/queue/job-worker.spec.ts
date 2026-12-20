import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { enqueueJob } from './enqueue-job';
import { JobWorker } from './job-worker';
import { buryJob, claimJob, completeJob, getNextRunAt, insertJob, releaseJob, retryJob } from './job.repository';
import type { Job } from './types';

vi.mock('./job.repository', () => ({
  buryJob: vi.fn(),
  claimJob: vi.fn(),
  completeJob: vi.fn(),
  extendClaim: vi.fn(),
  getNextRunAt: vi.fn(),
  insertJob: vi.fn(),
  releaseJob: vi.fn(),
  retryJob: vi.fn(),
}));

const NOW = new Date('2026-12-20T10:00:00Z');
const testJob = { type: 'test', schema: z.object({ n: z.number() }) };

const buildJob = (overrides: Partial<Job> = {}): Job => ({
  _id: new ObjectId(),
  type: 'test',
  payload: { n: 1 },
  status: 'running',
  attempts: 1,
  maxAttempts: 3,
  runAt: NOW,
  createdAt: NOW,
  ...overrides,
});

describe('JobWorker', () => {
  let worker: JobWorker;
  const run = vi.fn();
  const onDead = vi.fn();

  function queueOneJob(job: Job): void {
    vi.mocked(getNextRunAt).mockResolvedValueOnce(NOW);
    vi.mocked(claimJob).mockResolvedValueOnce(job);
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.resetAllMocks();
    vi.mocked(getNextRunAt).mockResolvedValue(null);
    worker = new JobWorker().register(testJob, { run, onDead });
  });

  afterEach(async () => {
    await worker.stop();
    vi.useRealTimers();
  });

  it('should read the database once a minute while there is nothing to do', async () => {
    worker.start();
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(getNextRunAt).toHaveBeenCalledTimes(11);
    expect(claimJob).not.toHaveBeenCalled();
  });

  it('should wake up as soon as a job is enqueued', async () => {
    worker.start();
    await vi.advanceTimersByTimeAsync(1000);
    vi.mocked(insertJob).mockResolvedValue(true);
    const job = buildJob();
    queueOneJob(job);

    await enqueueJob(testJob, { n: 1 });
    await vi.advanceTimersByTimeAsync(0);

    expect(run).toHaveBeenCalledWith({ n: 1 }, job);
    expect(completeJob).toHaveBeenCalledWith(job);
  });

  test.each([
    { attempts: 1, delayMs: 15_000 },
    { attempts: 2, delayMs: 30_000 },
    { attempts: 12, delayMs: 10 * 60_000 },
  ])('should retry attempt $attempts after $delayMs ms', async ({ attempts, delayMs }) => {
    const job = buildJob({ attempts, maxAttempts: 20 });
    queueOneJob(job);
    run.mockRejectedValue(new Error('boom'));

    worker.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(retryJob).toHaveBeenCalledWith(job, new Date(NOW.getTime() + delayMs), 'boom');
    expect(onDead).not.toHaveBeenCalled();
  });

  it('should bury a job after its last attempt', async () => {
    const job = buildJob({ attempts: 3 });
    queueOneJob(job);
    run.mockRejectedValue(new Error('boom'));

    worker.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(buryJob).toHaveBeenCalledWith(job, 'boom');
    expect(onDead).toHaveBeenCalledWith({ n: 1 }, job);
    expect(onDead).toHaveBeenCalledBefore(vi.mocked(buryJob));
  });

  test.each([
    { attempts: 3, buried: false },
    { attempts: 7, buried: false },
    { attempts: 8, buried: true },
  ])('should keep a dead job open until it is reported, but not forever: attempt $attempts, buried=$buried', async ({ attempts, buried }) => {
    queueOneJob(buildJob({ attempts }));
    run.mockRejectedValue(new Error('boom'));
    onDead.mockRejectedValue(new Error('mongo down'));

    worker.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(onDead).toHaveBeenCalledTimes(1);
    expect(buryJob).toHaveBeenCalledTimes(buried ? 1 : 0);
  });

  it('should put back a job that was claimed while stopping', async () => {
    const job = buildJob();
    let finishClaim = (_job: Job) => {};
    vi.mocked(getNextRunAt).mockResolvedValueOnce(NOW);
    vi.mocked(claimJob).mockReturnValueOnce(new Promise((resolve) => (finishClaim = resolve)));
    worker.start();
    await vi.advanceTimersByTimeAsync(0);

    let stopped = false;
    const stopping = (async () => {
      await worker.stop();
      stopped = true;
    })();
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toEqual(false);
    finishClaim(job);
    await stopping;

    expect(releaseJob).toHaveBeenCalledWith(job);
    expect(run).not.toHaveBeenCalled();
  });

  it('should keep going after a database error', async () => {
    vi.mocked(getNextRunAt).mockRejectedValueOnce(new Error('mongo down'));
    worker.start();
    await vi.advanceTimersByTimeAsync(0);
    queueOneJob(buildJob());

    await vi.advanceTimersByTimeAsync(60_000);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('should claim nothing after it stops', async () => {
    worker.start();
    await vi.advanceTimersByTimeAsync(0);
    await worker.stop();
    vi.mocked(getNextRunAt).mockClear();

    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(getNextRunAt).not.toHaveBeenCalled();
  });
});
