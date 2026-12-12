import { getMongoCollection } from '@core/mongo';
import type { CalendarEventDateTime } from '../types';
import { getEventsForDate, getTomorrowEvents, upsertCalendarEvents } from './calendar-event.repository';

vi.mock('@core/mongo', () => ({ getMongoCollection: vi.fn() }));

type StoredEvent = { readonly summary: string; readonly start: CalendarEventDateTime };
type EventsFilter = { readonly $or: [{ readonly 'start.dateTime': { readonly $gte: string; readonly $lt: string } }, { readonly 'start.date': string }] };

describe('calendar event repository', () => {
  const updateOne = vi.fn();
  let stored: StoredEvent[];

  // Applies the query the way MongoDB does: string comparison on the stored text.
  function find({ $or: [timed, allDay] }: EventsFilter) {
    const { $gte, $lt } = timed['start.dateTime'];
    const matches = stored.filter(({ start }) => (start.dateTime !== undefined && start.dateTime >= $gte && start.dateTime < $lt) || start.date === allDay['start.date']);
    const toArray = async () => matches;
    return { sort: () => ({ toArray }), toArray };
  }

  function storeTimed(...dateTimes: string[]): void {
    stored = dateTimes.map((dateTime) => ({ summary: dateTime, start: { dateTime } }));
  }

  function storeAllDay(...dates: string[]): void {
    stored = dates.map((date) => ({ summary: date, start: { date } }));
  }

  beforeEach(() => {
    vi.resetAllMocks();
    stored = [];
    vi.mocked(getMongoCollection).mockReturnValue({ find, updateOne } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  describe.each(['UTC', 'Asia/Jerusalem', 'America/New_York'])('with the server in %s', (timeZone) => {
    beforeEach(() => {
      vi.stubEnv('TZ', timeZone);
    });

    test.each([
      { case: 'midday', now: '2026-08-10T09:00:00Z', expected: '2026-08-10' },
      { case: 'after midnight in Jerusalem but not yet in UTC', now: '2026-08-10T21:30:00Z', expected: '2026-08-11' },
      { case: 'the last day of the year', now: '2026-12-31T10:00:00Z', expected: '2026-12-31' },
      { case: 'the start of the 25-hour day', now: '2026-10-24T21:30:00Z', expected: '2026-10-25' },
    ])('getEventsForDate() should return the events of $expected for $case', async ({ now, expected }) => {
      const days = ['2026-08-09', '2026-08-10', '2026-08-11', '2026-08-12', '2026-10-24', '2026-10-25', '2026-10-26', '2026-12-30', '2026-12-31', '2027-01-01'];

      storeAllDay(...days);
      expect((await getEventsForDate(new Date(now))).map(({ summary }) => summary)).toEqual([expected]);

      storeTimed(...days.map((day) => `${day}T10:00:00+02:00`));
      expect((await getEventsForDate(new Date(now))).map(({ summary }) => summary)).toEqual([`${expected}T10:00:00+02:00`]);
    });

    test.each([
      { case: 'UTC text dated the day before', start: { dateTime: '2026-08-09T22:30:00Z' }, included: true },
      { case: 'UTC text dated the same day, past midnight in Jerusalem', start: { dateTime: '2026-08-10T21:30:00Z' }, included: false },
      { case: 'a Pacific evening that is already the next day in Jerusalem', start: { dateTime: '2026-08-09T20:00:00-07:00' }, included: true },
      { case: 'a Tokyo morning that is still the previous day in Jerusalem', start: { dateTime: '2026-08-10T04:00:00+09:00' }, included: false },
      { case: 'a Pacific/Kiritimati date one day ahead', start: { dateTime: '2026-08-11T08:00:00+14:00' }, included: true },
      { case: 'no offset, in Jerusalem by default', start: { dateTime: '2026-08-10T00:30:00' }, included: true },
      { case: 'no offset, in its own timezone', start: { dateTime: '2026-08-09T20:00:00', timeZone: 'America/Los_Angeles' }, included: true },
      { case: 'exactly midnight', start: { dateTime: '2026-08-10T00:00:00+03:00' }, included: true },
      { case: 'exactly the next midnight', start: { dateTime: '2026-08-11T00:00:00+03:00' }, included: false },
    ])('getEventsForDate() should return included=$included for an event stored as $case', async ({ start, included }) => {
      stored = [{ summary: 'event', start }];

      expect((await getEventsForDate(new Date('2026-08-10T09:00:00Z'))).length).toEqual(included ? 1 : 0);
    });

    it('getEventsForDate() should list all-day events first and the rest by actual start time', async () => {
      storeTimed('2026-08-10T07:00:00Z', '2026-08-10T09:00:00+03:00');
      stored.push({ summary: 'all day', start: { date: '2026-08-10' } });

      expect((await getEventsForDate(new Date('2026-08-10T09:00:00Z'))).map(({ summary }) => summary)).toEqual(['all day', '2026-08-10T09:00:00+03:00', '2026-08-10T07:00:00Z']);
    });

    test.each([
      { case: 'the nightly summary', now: '2026-08-10T20:00:00Z', expected: '2026-08-11' },
      { case: 'the nightly summary before clocks go forward', now: '2026-03-26T21:00:00Z', expected: '2026-03-27' },
      { case: 'the nightly summary before clocks go back', now: '2026-10-24T20:00:00Z', expected: '2026-10-25' },
      { case: 'just after midnight on the day clocks go back', now: '2026-10-24T21:30:00Z', expected: '2026-10-26' },
    ])('getTomorrowEvents() should return the events of $expected for $case', async ({ now, expected }) => {
      vi.useFakeTimers({ now: new Date(now) });
      storeAllDay('2026-03-26', '2026-03-27', '2026-03-28', '2026-08-10', '2026-08-11', '2026-08-12', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27');

      expect((await getTomorrowEvents()).map(({ summary }) => summary)).toEqual([expected]);
    });
  });

  describe('upsertCalendarEvents()', () => {
    it('should count inserted and changed events separately and leave unchanged ones out of both', async () => {
      updateOne
        .mockResolvedValueOnce({ upsertedCount: 1, modifiedCount: 0 })
        .mockResolvedValueOnce({ upsertedCount: 0, modifiedCount: 1 })
        .mockResolvedValueOnce({ upsertedCount: 0, modifiedCount: 0 });
      const events = ['new', 'changed', 'unchanged'].map((googleEventId) => ({ googleEventId, summary: 'Event', start: { date: '2026-08-10' }, end: { date: '2026-08-11' } }));

      expect(await upsertCalendarEvents(events)).toEqual({ inserted: 1, updated: 1, total: 3 });
    });
  });
});
