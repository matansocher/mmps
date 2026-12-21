import { enqueueJob } from '@core/queue';
import { getErrorMessage, Logger } from '@core/utils';
import { reminderDueJob } from '@shared/jobs';

const logger = new Logger('shared:reminders:schedule');

// Best effort: the 15-minute reminder check still sends a reminder whose job was never queued.
export async function scheduleReminderCheck(at: Date): Promise<void> {
  // One job per moment, however many reminders share it.
  await enqueueJob(reminderDueJob, {}, { runAt: at, dedupeKey: `reminder-due:${at.getTime()}` }).catch((err) =>
    logger.warn(`Failed to queue a reminder check for ${at.toISOString()}: ${getErrorMessage(err)}`),
  );
}
