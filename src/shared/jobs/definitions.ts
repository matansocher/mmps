import { z } from 'zod';
import type { JobDefinition } from '@core/queue';

// Adding a job: define it here, and register its handler in the feature that runs it.
function defineJob<S extends z.ZodTypeAny>(definition: JobDefinition<S>): JobDefinition<S> {
  return definition;
}

export const exerciseReminderJob = defineJob({
  type: 'exercise-reminder',
  schema: z.object({}),
});

// Sends every reminder that is due when it runs. Queued for each reminder's due time and snooze end.
export const reminderDueJob = defineJob({
  type: 'reminder-due',
  schema: z.object({}),
});
