import { getMongoCollection } from '@core/mongo';
import { getTodayExercise } from './exercise.repository';

vi.mock('@core/mongo', () => ({ createUserRepository: vi.fn(() => ({})), getMongoCollection: vi.fn() }));

describe.each(['UTC', 'Asia/Jerusalem', 'America/New_York'])('getTodayExercise() with the server in %s', (timeZone) => {
  const findOne = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('TZ', timeZone);
    vi.mocked(getMongoCollection).mockReturnValue({ findOne } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  test.each([
    { case: 'the 19:00 reminder', now: '2026-08-10T16:00:00Z', from: '2026-08-09T21:00:00.000Z', to: '2026-08-10T21:00:00.000Z' },
    { case: 'just after midnight', now: '2026-08-10T21:30:00Z', from: '2026-08-10T21:00:00.000Z', to: '2026-08-11T21:00:00.000Z' },
    { case: 'the 25-hour day', now: '2026-10-25T10:00:00Z', from: '2026-10-24T21:00:00.000Z', to: '2026-10-25T22:00:00.000Z' },
  ])('should look between the two Jerusalem midnights at $case', async ({ now, from, to }) => {
    vi.useFakeTimers({ now: new Date(now) });

    await getTodayExercise(1);

    const { chatId, createdAt } = findOne.mock.calls[0][0];
    expect({ chatId, from: createdAt.$gte.toISOString(), to: createdAt.$lt.toISOString() }).toEqual({ chatId: 1, from, to });
  });
});
