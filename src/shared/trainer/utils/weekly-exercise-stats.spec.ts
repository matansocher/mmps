import { ObjectId } from 'mongodb';
import { getExercises } from '../mongo';
import { getWeeklyExerciseStats } from './weekly-exercise-stats';

vi.mock('../mongo', () => ({ getExercises: vi.fn() }));

// Saturday 22:00 in Jerusalem, when the weekly summary is sent.
const NOW = new Date('2026-08-15T19:00:00.000Z');

function mockExercises(...dates: string[]): void {
  vi.mocked(getExercises).mockResolvedValue(dates.map((date) => ({ _id: new ObjectId(), chatId: 1, createdAt: new Date(date) })));
}

describe('getWeeklyExerciseStats()', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should count only exercises of the current Sunday-Saturday week', async () => {
    mockExercises('2026-08-15T09:00:00.000Z', '2026-08-09T09:00:00.000Z', '2026-08-08T09:00:00.000Z');

    const { exerciseCount, exercisedWeekdays } = await getWeeklyExerciseStats(1);

    expect({ exerciseCount, exercisedWeekdays }).toEqual({ exerciseCount: 2, exercisedWeekdays: [0, 6] });
  });

  it('should list a weekday once when there were two workouts that day', async () => {
    mockExercises('2026-08-12T16:00:00.000Z', '2026-08-12T09:00:00.000Z');

    const { exerciseCount, exercisedWeekdays } = await getWeeklyExerciseStats(1);

    expect({ exerciseCount, exercisedWeekdays }).toEqual({ exerciseCount: 2, exercisedWeekdays: [3] });
  });

  it('should assign a workout to its weekday in Jerusalem rather than in UTC', async () => {
    mockExercises('2026-08-11T21:30:00.000Z');

    expect((await getWeeklyExerciseStats(1)).exercisedWeekdays).toEqual([3]);
  });

  it('should take the longest streak from the whole history', async () => {
    mockExercises('2026-08-15T09:00:00.000Z', '2026-07-03T09:00:00.000Z', '2026-07-02T09:00:00.000Z', '2026-07-01T09:00:00.000Z');

    const { currentStreak, longestStreak } = await getWeeklyExerciseStats(1);

    expect({ currentStreak, longestStreak }).toEqual({ currentStreak: 1, longestStreak: 3 });
  });

  it('should return an empty week when nothing was logged', async () => {
    mockExercises();

    expect(await getWeeklyExerciseStats(1)).toMatchObject({ exerciseCount: 0, exercisedWeekdays: [], currentStreak: 0, longestStreak: 0 });
  });

  describe.each(['UTC', 'Asia/Jerusalem', 'America/New_York'])('with the server in %s', (timeZone) => {
    beforeEach(() => {
      vi.stubEnv('TZ', timeZone);
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('should run the week from Sunday 00:00 to Saturday 23:59 in Jerusalem', async () => {
      mockExercises('2026-08-15T20:59:00.000Z', '2026-08-08T21:00:00.000Z', '2026-08-08T20:59:00.000Z');

      const { weekStart, weekEnd, exerciseCount, exercisedWeekdays } = await getWeeklyExerciseStats(1);

      expect([weekStart.toISOString(), weekEnd.toISOString()]).toEqual(['2026-08-08T21:00:00.000Z', '2026-08-15T20:59:59.999Z']);
      expect({ exerciseCount, exercisedWeekdays }).toEqual({ exerciseCount: 2, exercisedWeekdays: [0, 6] });
    });

    it('should count a current streak that began before this week, while the other stats stay weekly', async () => {
      // 00:30 in Jerusalem on each of the ten days from Thursday 6 August to Saturday 15 August
      mockExercises(...Array.from({ length: 10 }, (_, index) => `2026-08-${String(14 - index).padStart(2, '0')}T21:30:00.000Z`));

      const { exerciseCount, exercisedWeekdays, currentStreak, longestStreak } = await getWeeklyExerciseStats(1);

      expect({ exerciseCount, exercisedWeekdays, currentStreak, longestStreak }).toEqual({ exerciseCount: 7, exercisedWeekdays: [0, 1, 2, 3, 4, 5, 6], currentStreak: 10, longestStreak: 10 });
    });

    it('should still show the streak at the start of a week without workouts yet, and drop it once a day was missed', async () => {
      mockExercises('2026-08-15T09:00:00.000Z', '2026-08-14T09:00:00.000Z');

      vi.setSystemTime(new Date('2026-08-16T06:00:00.000Z'));
      expect(await getWeeklyExerciseStats(1)).toMatchObject({ exerciseCount: 0, currentStreak: 2 });

      vi.setSystemTime(new Date('2026-08-16T21:30:00.000Z'));
      expect(await getWeeklyExerciseStats(1)).toMatchObject({ exerciseCount: 0, currentStreak: 0 });
    });

    it('should start the new week at midnight in Jerusalem', async () => {
      vi.setSystemTime(new Date('2026-08-15T21:30:00.000Z'));
      mockExercises('2026-08-15T21:15:00.000Z', '2026-08-15T19:00:00.000Z');

      expect((await getWeeklyExerciseStats(1)).exerciseCount).toEqual(1);
    });
  });
});
