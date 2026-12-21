import { enqueueJob } from '@core/queue';
import { reminderDueJob } from '@shared/jobs';
import { scheduleReminderCheck } from './schedule-reminder-check';

vi.mock('@core/queue', () => ({ enqueueJob: vi.fn() }));

describe('scheduleReminderCheck()', () => {
  const at = new Date('2026-12-21T18:00:00Z');

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(enqueueJob).mockResolvedValue();
  });

  it('should queue one check per moment', async () => {
    await scheduleReminderCheck(at);

    expect(enqueueJob).toHaveBeenCalledExactlyOnceWith(reminderDueJob, {}, { runAt: at, dedupeKey: `reminder-due:${at.getTime()}` });
  });

  it('should not fail the reminder change when queueing fails', async () => {
    vi.mocked(enqueueJob).mockRejectedValue(new Error('mongo down'));

    await expect(scheduleReminderCheck(at)).resolves.toBeUndefined();
  });
});
