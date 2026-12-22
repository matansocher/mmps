import type { CalendarEvent } from '../types';
import { getEventsForDate } from './get-events-for-date';
import { listEvents } from './list-events';

vi.mock('./list-events', () => ({ listEvents: vi.fn() }));

const DATE = new Date('2026-12-22T18:00:00+02:00');

function allDay(summary: string, date: string, endDate: string): CalendarEvent {
  return { summary, start: { date }, end: { date: endDate } };
}

function timed(summary: string, start: string, end: string): CalendarEvent {
  return { summary, start: { dateTime: start }, end: { dateTime: end } };
}

describe('getEventsForDate()', () => {
  it('should query exactly one local day', async () => {
    vi.mocked(listEvents).mockResolvedValue([]);

    await getEventsForDate(DATE);

    expect(listEvents).toHaveBeenCalledWith({ timeMin: '2026-12-21T22:00:00.000Z', timeMax: '2026-12-22T22:00:00.000Z' });
  });

  it('should drop events that started on an earlier day', async () => {
    const birthday = allDay('Dana birthday', '2026-12-22', '2026-12-23');
    const midnight = timed('Midnight', '2026-12-22T00:00:00+02:00', '2026-12-22T01:00:00+02:00');
    const otherOffset = timed('Other offset', '2026-12-21T23:30:00Z', '2026-12-22T00:30:00Z');
    vi.mocked(listEvents).mockResolvedValue([
      allDay('Trip', '2026-12-20', '2026-12-25'),
      timed('Overnight', '2026-12-21T23:00:00+02:00', '2026-12-22T02:00:00+02:00'),
      birthday,
      midnight,
      otherOffset,
    ]);

    expect(await getEventsForDate(DATE)).toEqual([birthday, midnight, otherOffset]);
  });

  it('should give untitled events a title', async () => {
    const untitled = { start: { date: '2026-12-22' }, end: { date: '2026-12-23' } };
    vi.mocked(listEvents).mockResolvedValue([untitled as CalendarEvent]);

    expect(await getEventsForDate(DATE)).toEqual([{ ...untitled, summary: '(No title)' }]);
  });
});
