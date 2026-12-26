import { formatHebrewDateTime } from './format-hebrew-date-time';

describe('formatHebrewDateTime()', () => {
  test.each([
    { date: '2026-05-10T09:00:00Z', expected: 'יום ראשון, 10 במאי, 12:00' },
    { date: '2026-12-25T22:30:00Z', expected: 'יום שבת, 26 בדצמבר, 00:30' },
  ])('should format $date in Israel time', ({ date, expected }) => {
    expect(formatHebrewDateTime(new Date(date))).toEqual(expected);
  });
});
