import type { CalendarEvent } from '@services/google-calendar';
import { toUpcomingBirthdays } from './upcoming-birthdays.tool';

vi.mock('@services/google-calendar', () => ({ listEvents: vi.fn() }));

function allDay(summary: string, date: string): CalendarEvent {
  return { summary, start: { date }, end: { date } };
}

describe('toUpcomingBirthdays()', () => {
  it('should keep all-day birthday events, soonest first, with days until each', () => {
    const events = [
      allDay("Dana's birthday", '2026-12-20'),
      { summary: 'Birthday party planning', start: { dateTime: '2026-12-16T18:00:00+02:00' }, end: { dateTime: '2026-12-16T19:00:00+02:00' } },
      allDay('Birthday - Avi', '2026-12-15'),
      allDay('Vacation', '2026-12-17'),
    ];
    expect(toUpcomingBirthdays(events, '2026-12-15')).toEqual({
      today: '2026-12-15',
      birthdays: [
        { name: 'Avi', title: 'Birthday - Avi', date: '2026-12-15', daysUntil: 0 },
        { name: 'Dana', title: "Dana's birthday", date: '2026-12-20', daysUntil: 5 },
      ],
    });
  });

  it('should drop birthdays that already passed', () => {
    expect(toUpcomingBirthdays([allDay("Noa's birthday", '2026-12-14')], '2026-12-15').birthdays).toEqual([]);
  });

  test.each([
    { title: "Dana's Birthday", expected: 'Dana' },
    { title: 'Yossi birthday 🎂', expected: 'Yossi' },
    { title: 'Birthday', expected: 'Birthday' },
  ])('should name "$title" as $expected', ({ title, expected }) => {
    expect(toUpcomingBirthdays([allDay(title, '2026-12-15')], '2026-12-15').birthdays[0].name).toEqual(expected);
  });
});
