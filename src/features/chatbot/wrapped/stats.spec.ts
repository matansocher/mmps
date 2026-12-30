import type { Reminder } from '@shared/reminders';
import type { Exercise } from '@shared/trainer';
import type { Subscription } from '@shared/wolt';
import type { Country, GameLog } from '@shared/worldly';
import { buildWrappedStats, type WrappedData } from './stats';

const EMPTY: WrappedData = { year: 2026, exercises: [], reminders: [], gameLogs: [], countries: [], subscriptions: [], events: [] };

const square = (size: number) => ({
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [size, 0],
      [size, size],
      [0, 0],
    ],
  ],
});
const country = (name: string, lon: number) => ({ name, hebrewName: `he-${name}`, emoji: '🏳️', continent: 'Oceania', lat: 0, lon, geometry: square(1) }) as unknown as Country;
const exercise = (date: string) => ({ createdAt: new Date(date) }) as Exercise;
const answer = (correct: string, selected?: string) => ({ correct, selected, createdAt: new Date('2026-02-01T10:00:00Z') }) as GameLog;

describe('buildWrappedStats()', () => {
  it('should leave out every part without enough data', () => {
    expect(buildWrappedStats(EMPTY)).toEqual({ year: 2026, workouts: null, trip: null, nemesis: null, craving: null, reminders: null });
  });

  it('should count workout days once, in the Israeli calendar year', () => {
    const inYear = Array.from({ length: 10 }, (_, i) => exercise(`2026-03-${10 + i}T17:00:00Z`));
    const exercises = [...inYear, inYear[0], exercise('2025-12-31T21:00:00Z'), exercise('2025-12-31T22:30:00Z')];
    const { workouts } = buildWrappedStats({ ...EMPTY, exercises });
    expect(workouts?.days).toHaveLength(11);
    expect(workouts?.days[0]).toEqual('2026-01-01');
    expect(workouts).toMatchObject({ previousYearDays: 1, longestStreak: 10, favoriteHour: 19 });
  });

  it('should pick the country with the most mistakes and ignore unanswered questions', () => {
    const gameLogs = [...Array.from({ length: 3 }, () => answer('Samoa', 'Fiji')), answer('Samoa', 'Samoa'), answer('Fiji', 'Tonga'), answer('Fiji')];
    const countries = [country('Samoa', 10), country('Fiji', 20), country('Tonga', 30), country('Palau', 90)];
    const { nemesis } = buildWrappedStats({ ...EMPTY, gameLogs, countries });
    expect(nemesis).toMatchObject({ name: 'he-Samoa', asked: 4, wrong: 3, totalAnswered: 5, accuracyPercent: 20 });
    expect(nemesis?.options.map(({ name }) => name)).toEqual(['he-Fiji', 'he-Samoa', 'he-Tonga']);
  });

  it('should find the busiest day of the most wanted restaurant', () => {
    const alert = (restaurant: string, day: string, isSuccess: boolean) => ({ restaurant, isSuccess, createdAt: new Date(`${day}T15:00:00Z`) }) as Subscription;
    const subscriptions = [alert('Pizza', '2026-02-01', false), alert('Pizza', '2026-02-02', false), alert('Pizza', '2026-02-02', true), alert('Sushi', '2026-02-02', true)];
    expect(buildWrappedStats({ ...EMPTY, subscriptions }).craving).toEqual({ restaurant: 'Pizza', alerts: 3, opened: 1, busiestDay: '2026-02-02', busiestDayAlerts: 2 });
  });

  it('should count reminders to talk to someone and find the farthest open one', () => {
    const reminder = (message: string, status: string, dueDate: string) => ({ message, status, dueDate: new Date(dueDate), createdAt: new Date('2026-04-01T10:00:00Z') }) as Reminder;
    const reminders = [
      ...Array.from({ length: 8 }, () => reminder('לדבר עם דנה', 'completed', '2026-04-02T10:00:00Z')),
      reminder('Passport', 'pending', '2027-02-01T10:00:00Z'),
      reminder('Passport', 'pending', '2027-08-01T10:00:00Z'),
    ];
    expect(buildWrappedStats({ ...EMPTY, reminders }).reminders).toEqual({ total: 10, completed: 8, talks: 8, farthest: { message: 'Passport', dueDate: '2027-08-01', times: 2 } });
  });
});
