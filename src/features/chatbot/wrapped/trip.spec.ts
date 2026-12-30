import { findLongestTrip } from './trip';

const event = (title: string, start: string) => ({ title, start: new Date(start) });

const WEEKEND = [event('Flight A1: Tel Aviv to Rome', '2026-03-01T08:00:00Z'), event('Flight A2: Rome to Tel Aviv', '2026-03-04T08:00:00Z')];
const LONG_TRIP = [
  event('Flight B1 100: Tel Aviv to Athens', '2026-06-10T11:30:00Z'),
  event('Flight B2: Athens to New York', '2026-06-11T00:55:00Z'),
  event('Flight B3: New York to Paris', '2026-06-29T10:30:00Z'),
  event('Flight B4: Paris to Tel Aviv', '2026-06-30T05:10:00Z'),
];

describe('findLongestTrip()', () => {
  it('should return the longest round trip with the way there', () => {
    expect(findLongestTrip([...LONG_TRIP, event('Flight museum', '2026-06-19T02:20:00Z'), ...WEEKEND])).toEqual({
      stops: ['Tel Aviv', 'Athens', 'New York'],
      destination: 'New York',
      startDate: '2026-06-10',
      endDate: '2026-06-30',
      nights: 20,
    });
  });

  test.each([
    { name: 'there are no flights', events: [event('Dentist', '2026-01-01T08:00:00Z')] },
    { name: 'the way home is missing', events: LONG_TRIP.slice(0, 2) },
  ])('should return null when $name', ({ events }) => {
    expect(findLongestTrip(events)).toBeNull();
  });
});
