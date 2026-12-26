import { ObjectId } from 'mongodb';
import { getExercises } from '../mongo';
import { getNewStreakRecord } from './new-streak-record';

vi.mock('../mongo', () => ({ getExercises: vi.fn() }));

describe('getNewStreakRecord()', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-08-10T16:00:00Z') }));
  afterEach(() => vi.useRealTimers());

  test.each([
    { name: 'no workouts', days: [], expected: null },
    { name: 'a single workout', days: ['08-10'], expected: null },
    { name: 'the day the old best is beaten', days: ['08-10', '08-09', '08-08', '07-02', '07-01'], expected: 3 },
    { name: 'the day after the old best was beaten', days: ['08-10', '08-09', '08-08', '08-07', '07-02', '07-01'], expected: null },
    { name: 'a streak that equals the best one', days: ['08-10', '08-09', '07-02', '07-01'], expected: null },
    { name: 'a first streak ever', days: ['08-10', '08-09'], expected: 2 },
  ])('should return $expected for $name', async ({ days, expected }) => {
    vi.mocked(getExercises).mockResolvedValue(days.map((day) => ({ _id: new ObjectId(), chatId: 1, createdAt: new Date(`2026-${day}T15:00:00Z`) })));
    expect(await getNewStreakRecord(1)).toEqual(expected);
  });
});
