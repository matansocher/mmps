import { getStartOfDay } from './get-start-of-day';

describe.each(['UTC', 'Asia/Jerusalem', 'America/New_York'])('getStartOfDay() with the server in %s', (timeZone) => {
  beforeEach(() => {
    vi.stubEnv('TZ', timeZone);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test.each([
    { case: 'a summer day', date: '2026-08-10T09:00:00Z', offset: 0, expected: '2026-08-09T21:00:00.000Z' },
    { case: 'a winter day', date: '2026-01-10T09:00:00Z', offset: 0, expected: '2026-01-09T22:00:00.000Z' },
    { case: 'just after midnight in Jerusalem', date: '2026-08-10T21:30:00Z', offset: 0, expected: '2026-08-10T21:00:00.000Z' },
    { case: 'the 23-hour day', date: '2026-03-26T21:30:00Z', offset: 1, expected: '2026-03-26T22:00:00.000Z' },
    { case: 'the day after the 23-hour day', date: '2026-03-27T09:00:00Z', offset: 1, expected: '2026-03-27T21:00:00.000Z' },
    { case: 'the day after the 25-hour day', date: '2026-10-24T21:30:00Z', offset: 1, expected: '2026-10-25T22:00:00.000Z' },
    { case: 'a previous month', date: '2026-03-01T09:00:00Z', offset: -1, expected: '2026-02-27T22:00:00.000Z' },
  ])('should return $expected for $case', ({ date, offset, expected }) => {
    expect(getStartOfDay(new Date(date), offset).toISOString()).toEqual(expected);
  });
});
