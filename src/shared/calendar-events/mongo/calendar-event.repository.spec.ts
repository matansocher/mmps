import { getMongoCollection } from '@core/mongo';
import { getEventsForDate, getTomorrowEvents, upsertCalendarEvents } from './calendar-event.repository';

vi.mock('@core/mongo', () => ({ getMongoCollection: vi.fn() }));

describe('calendar event repository', () => {
  const find = vi.fn();
  const updateOne = vi.fn();

  function getQueriedRange(): { readonly from: string; readonly to: string; readonly allDay: string } {
    const [timed, allDay] = find.mock.calls[0][0].$or;
    return { from: timed['start.dateTime'].$gte, to: timed['start.dateTime'].$lt, allDay: allDay['start.date'] };
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('TZ', 'UTC');
    find.mockReturnValue({ sort: () => ({ toArray: async () => [] }) });
    vi.mocked(getMongoCollection).mockReturnValue({ find, updateOne } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  describe('getEventsForDate()', () => {
    test.each([
      { case: 'midday', date: '2026-08-10T09:00:00.000Z', from: '2026-08-10', to: '2026-08-11' },
      { case: 'after midnight in Jerusalem but not yet in UTC', date: '2026-08-10T21:30:00.000Z', from: '2026-08-11', to: '2026-08-12' },
      { case: 'the last day of the year', date: '2026-12-31T10:00:00.000Z', from: '2026-12-31', to: '2027-01-01' },
    ])('should query the Jerusalem calendar day for $case', async ({ date, from, to }) => {
      await getEventsForDate(new Date(date));

      expect(getQueriedRange()).toEqual({ from: `${from}T00:00:00`, to: `${to}T00:00:00`, allDay: from });
    });
  });

  describe('getTomorrowEvents()', () => {
    it('should query the next Jerusalem day when the nightly summary runs at 23:00', async () => {
      vi.useFakeTimers({ now: new Date('2026-08-10T20:00:00.000Z') });

      await getTomorrowEvents();

      expect(getQueriedRange()).toEqual({ from: '2026-08-11T00:00:00', to: '2026-08-12T00:00:00', allDay: '2026-08-11' });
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
