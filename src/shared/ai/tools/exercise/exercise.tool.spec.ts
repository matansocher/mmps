import { ObjectId } from 'mongodb';
import { addExercise, getExercises } from '@shared/trainer';
import { exerciseTool } from './exercise.tool';

vi.mock('@shared/trainer', async () => ({
  ...(await vi.importActual<typeof import('@shared/trainer/utils/get-week-range')>('@shared/trainer/utils/get-week-range')),
  addExercise: vi.fn(),
  getExercises: vi.fn(),
  getTodayExercise: vi.fn(),
}));

// Monday 19:00 in Jerusalem
const NOW = new Date('2026-08-10T16:00:00Z');

function mockExercises(...dates: string[]): void {
  vi.mocked(getExercises).mockResolvedValue(dates.map((date) => ({ _id: new ObjectId(), chatId: 1, createdAt: new Date(date) })));
}

describe('exerciseTool', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('log', () => {
    const TODAY = '2026-08-10T15:59:00Z';
    const YESTERDAY = '2026-08-09T16:00:00Z';
    const TWO_DAYS_AGO = '2026-08-08T16:00:00Z';

    test.each([
      { case: 'the first workout ever', dates: [TODAY], brokeRecord: false },
      { case: 'a first workout after a break', dates: [TODAY, '2026-08-01T16:00:00Z'], brokeRecord: false },
      { case: 'a streak longer than any before', dates: [TODAY, YESTERDAY, TWO_DAYS_AGO, '2026-07-02T16:00:00Z', '2026-07-01T16:00:00Z'], brokeRecord: true },
      { case: 'a streak that only equals the best one', dates: [TODAY, YESTERDAY, '2026-07-02T16:00:00Z', '2026-07-01T16:00:00Z'], brokeRecord: false },
    ])('should return brokeRecord=$brokeRecord for $case', async ({ dates, brokeRecord }) => {
      vi.mocked(addExercise).mockResolvedValue(true);
      mockExercises(...dates);

      const { stats } = JSON.parse(await exerciseTool.invoke({ action: 'log' }));

      expect(stats.brokeRecord).toEqual(brokeRecord);
    });

    it('should not announce the record again when today was already logged', async () => {
      vi.mocked(addExercise).mockResolvedValue(false);
      mockExercises(TODAY, YESTERDAY, TWO_DAYS_AGO);

      const { message, stats } = JSON.parse(await exerciseTool.invoke({ action: 'log' }));

      expect({ message, brokeRecord: stats.brokeRecord }).toEqual({ message: 'Exercise was already logged today', brokeRecord: false });
    });
  });

  it('should group the history by the Jerusalem date', async () => {
    mockExercises('2026-08-09T21:30:00Z', '2026-08-09T20:30:00Z');

    const { exercisesByDate } = JSON.parse(await exerciseTool.invoke({ action: 'get_history' }));

    expect(exercisesByDate).toEqual([
      { date: '2026-08-10', count: 1 },
      { date: '2026-08-09', count: 1 },
    ]);
  });

  it('should count this week from Sunday midnight in Jerusalem', async () => {
    mockExercises('2026-08-10T15:00:00Z', '2026-08-08T21:30:00Z', '2026-08-08T20:30:00Z');

    const { thisWeek } = JSON.parse(await exerciseTool.invoke({ action: 'get_streaks' }));

    expect(thisWeek).toEqual({ count: 2, days: ['Monday', 'Sunday'] });
  });

  it('should count a day once in this week when it was logged several times', async () => {
    mockExercises('2026-08-10T15:00:22Z', '2026-08-10T15:00:11Z', '2026-08-10T15:00:00Z');

    const { thisWeek } = JSON.parse(await exerciseTool.invoke({ action: 'get_streaks' }));

    expect(thisWeek).toEqual({ count: 1, days: ['Monday'] });
  });
});
