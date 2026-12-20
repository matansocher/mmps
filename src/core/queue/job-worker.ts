import type { z } from 'zod';
import { getErrorMessage, Logger, sleep } from '@core/utils';
import { onJobEnqueued } from './enqueue-job';
import { buryJob, claimJob, completeJob, extendClaim, getNextRunAt, retryJob } from './job.repository';
import type { Job, JobDefinition, JobHandler } from './types';

const DEFAULT_OPTIONS = {
  concurrency: 3,
  leaseMs: 2 * 60_000, // how long a crashed job waits before it is taken again. Extended while a job runs
  retryDelayMs: 15_000, // doubles on every attempt
  maxIdleMs: 60_000, // the longest wait between two reads of the database
};

const DRAIN_TIMEOUT_MS = 5_000; // the process is killed 10 seconds after a shutdown starts

type RegisteredHandler = {
  readonly run: (job: Job) => Promise<void>;
  readonly onDead: (job: Job) => Promise<void>;
};

// Runs jobs at least once: a crash after the work but before completeJob() repeats the job.
export class JobWorker {
  private readonly logger = new Logger('core:queue:worker');
  private readonly options: typeof DEFAULT_OPTIONS;
  private readonly handlers = new Map<string, RegisteredHandler>();
  private readonly running = new Set<Promise<void>>();
  private timer?: ReturnType<typeof setTimeout>;
  private unsubscribe?: () => void;
  private started = false;
  private claiming = false;
  private wokenWhileClaiming = false;

  constructor(options: Partial<typeof DEFAULT_OPTIONS> = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  register<S extends z.ZodTypeAny>({ type, schema }: JobDefinition<S>, { run, onDead }: JobHandler<z.infer<S>>): this {
    this.handlers.set(type, {
      run: async (job) => run(schema.parse(job.payload), job),
      onDead: async (job) => onDead?.(schema.parse(job.payload), job),
    });
    return this;
  }

  start(): void {
    this.started = true;
    this.unsubscribe = onJobEnqueued(() => this.wake());
    this.wake();
    this.logger.log(`Started for jobs: ${[...this.handlers.keys()].join(', ')}`);
  }

  // Jobs that don't finish in time are taken again once their claim expires.
  async stop(): Promise<void> {
    this.started = false;
    this.unsubscribe?.();
    clearTimeout(this.timer);
    await Promise.race([Promise.allSettled(this.running), sleep(DRAIN_TIMEOUT_MS)]);
  }

  private wake(): void {
    if (!this.started) return;
    if (this.claiming) {
      this.wokenWhileClaiming = true;
      return;
    }
    void this.claimDueJobs();
  }

  private async claimDueJobs(): Promise<void> {
    this.claiming = true;
    this.wokenWhileClaiming = false;
    clearTimeout(this.timer);
    let waitMs = this.options.maxIdleMs;
    try {
      const types = [...this.handlers.keys()];
      while (this.started && this.running.size < this.options.concurrency) {
        const nextRunAt = await getNextRunAt(types);
        const dueInMs = nextRunAt ? nextRunAt.getTime() - Date.now() : Infinity;
        if (dueInMs > 0) {
          waitMs = Math.min(dueInMs, waitMs);
          break;
        }
        const job = this.started ? await claimJob(types, this.options.leaseMs) : null;
        if (job) this.track(job);
      }
    } catch (err) {
      this.logger.error(`Failed to claim jobs: ${getErrorMessage(err)}`);
    } finally {
      this.claiming = false;
    }
    if (this.wokenWhileClaiming) {
      this.wake();
    } else if (this.started) {
      this.timer = setTimeout(() => this.wake(), waitMs);
    }
  }

  private track(job: Job): void {
    const execution = this.execute(job)
      .catch((err) => this.logger.error(`Failed to save the result of ${job.type} job ${job._id}: ${getErrorMessage(err)}`))
      .finally(() => {
        this.running.delete(execution);
        this.wake();
      });
    this.running.add(execution);
  }

  private async execute(job: Job): Promise<void> {
    const handler = this.handlers.get(job.type);
    if (!handler) return;
    // Every earlier attempt died without reporting back, so running it again may just crash the app again.
    if (job.attempts > job.maxAttempts) {
      await this.bury(job, handler, job.lastError ?? 'The app stopped during every attempt');
      return;
    }

    const heartbeat = setInterval(() => {
      extendClaim(job, this.options.leaseMs).catch((err) => this.logger.warn(`Failed to extend job ${job._id}: ${getErrorMessage(err)}`));
    }, this.options.leaseMs / 3);
    try {
      await handler.run(job);
    } catch (err) {
      await this.handleFailure(job, handler, getErrorMessage(err));
      return;
    } finally {
      clearInterval(heartbeat);
    }
    await completeJob(job);
    this.logger.log(`Finished ${job.type} job ${job._id} (attempt ${job.attempts})`);
  }

  private async handleFailure(job: Job, handler: RegisteredHandler, error: string): Promise<void> {
    if (job.attempts >= job.maxAttempts) {
      await this.bury(job, handler, error);
      return;
    }
    const delayMs = this.options.retryDelayMs * 2 ** (job.attempts - 1);
    this.logger.warn(`${job.type} job ${job._id} failed on attempt ${job.attempts}/${job.maxAttempts}, retrying in ${delayMs}ms: ${error}`);
    await retryJob(job, new Date(Date.now() + delayMs), error);
  }

  private async bury(job: Job, handler: RegisteredHandler, error: string): Promise<void> {
    this.logger.error(`${job.type} job ${job._id} is dead after ${job.maxAttempts} attempts: ${error}`);
    await buryJob(job, error);
    await handler.onDead(job);
  }
}
