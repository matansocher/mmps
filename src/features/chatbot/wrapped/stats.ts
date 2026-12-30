import { toZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getDateString, getDistance, getLongestStreak } from '@core/utils';
import type { Reminder } from '@shared/reminders';
import type { Exercise } from '@shared/trainer';
import type { Subscription } from '@shared/wolt';
import type { Country, GameLog } from '@shared/worldly';
import { buildCountryShape } from './country-shape';
import { findLongestTrip, type WrappedEvent } from './trip';
import type { WrappedCraving, WrappedNemesis, WrappedReminders, WrappedStats, WrappedWorkouts } from './types';

const MIN_WORKOUT_DAYS = 10;
const MIN_NEMESIS_MISTAKES = 3;
const MIN_ALERTS = 3;
const MIN_REMINDERS = 10;
const NEMESIS_OPTIONS = 3;
const TALK_REMINDER = /^(לדבר|להתקשר|talk to|call)\s/i;

export type WrappedData = {
  readonly year: number;
  readonly exercises: readonly Exercise[];
  readonly reminders: readonly Reminder[];
  readonly gameLogs: readonly GameLog[];
  readonly countries: readonly Country[];
  readonly subscriptions: readonly Subscription[];
  readonly events: readonly WrappedEvent[];
};

function groupBy<T>(items: readonly T[], getKey: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(getKey(item), [...(groups.get(getKey(item)) ?? []), item]);
  return groups;
}

function getLargestGroup<T>(items: readonly T[], getKey: (item: T) => string): [string, T[]] {
  return [...groupBy(items, getKey)].sort(([, a], [, b]) => b.length - a.length)[0];
}

const isInYear = (date: Date, year: number) => getDateString(date).startsWith(`${year}-`);

function getWorkouts(exercises: readonly Exercise[], year: number): WrappedWorkouts | null {
  const dates = exercises.map(({ createdAt }) => createdAt);
  const inYear = dates.filter((date) => isInYear(date, year));
  const days = [...new Set(inYear.map((date) => getDateString(date)))].sort();
  if (days.length < MIN_WORKOUT_DAYS) return null;
  return {
    days,
    previousYearDays: new Set(dates.filter((date) => isInYear(date, year - 1)).map((date) => getDateString(date))).size,
    longestStreak: getLongestStreak(inYear),
    favoriteHour: Number(getLargestGroup(inYear, (date) => String(toZonedTime(date, DEFAULT_TIMEZONE).getHours()))[0]),
    favoriteWeekday: Number(getLargestGroup(days, (day) => String(new Date(day).getUTCDay()))[0]),
  };
}

function getNemesis(gameLogs: readonly GameLog[], countries: readonly Country[]): WrappedNemesis | null {
  const isWrong = ({ selected, correct }: GameLog) => selected !== correct;
  const answered = gameLogs.filter(({ selected }) => selected);
  const known = new Map(countries.map((country) => [country.name, country]));
  const ranked = [...groupBy(answered, ({ correct }) => correct)]
    .map(([name, logs]) => ({ country: known.get(name), asked: logs.length, wrong: logs.filter(isWrong).length }))
    .sort((a, b) => b.wrong - a.wrong || a.asked - b.asked);

  const top = ranked.find(({ country }) => country && buildCountryShape(country));
  if (!top?.country || top.wrong < MIN_NEMESIS_MISTAKES) return null;

  const { country, asked, wrong } = top;
  const neighbours = countries
    .filter(({ name, continent, geometry }) => name !== country.name && continent === country.continent && geometry)
    .sort((a, b) => getDistance(country, a) - getDistance(country, b));
  const options = [country, ...neighbours.slice(0, NEMESIS_OPTIONS - 1)]
    .map((option) => ({ name: option.hebrewName, shape: buildCountryShape(option) ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    name: country.hebrewName,
    emoji: country.emoji,
    asked,
    wrong,
    totalAnswered: answered.length,
    accuracyPercent: Math.round((answered.filter((log) => !isWrong(log)).length / answered.length) * 100),
    options,
  };
}

function getCraving(subscriptions: readonly Subscription[]): WrappedCraving | null {
  if (!subscriptions.length) return null;
  const [restaurant, alerts] = getLargestGroup(subscriptions, (subscription) => subscription.restaurant);
  if (alerts.length < MIN_ALERTS) return null;
  const [busiestDay, busiestDayAlerts] = getLargestGroup(alerts, ({ createdAt }) => getDateString(createdAt));
  return { restaurant, alerts: alerts.length, opened: alerts.filter(({ isSuccess }) => isSuccess).length, busiestDay, busiestDayAlerts: busiestDayAlerts.length };
}

function getReminders(reminders: readonly Reminder[], year: number): WrappedReminders | null {
  if (reminders.length < MIN_REMINDERS) return null;
  const farthest = reminders.filter(({ status, dueDate }) => status !== 'completed' && getDateString(dueDate) > `${year}-12-31`).sort((a, b) => b.dueDate.getTime() - a.dueDate.getTime())[0];
  return {
    total: reminders.length,
    completed: reminders.filter(({ status }) => status === 'completed').length,
    talks: reminders.filter(({ message }) => TALK_REMINDER.test(message)).length,
    farthest: farthest ? { message: farthest.message, dueDate: getDateString(farthest.dueDate), times: reminders.filter(({ message }) => message === farthest.message).length } : null,
  };
}

export function buildWrappedStats({ year, exercises, reminders, gameLogs, countries, subscriptions, events }: WrappedData): WrappedStats {
  const ofYear = <T extends { readonly createdAt: Date }>(items: readonly T[]) => items.filter(({ createdAt }) => isInYear(createdAt, year));
  return {
    year,
    workouts: getWorkouts(exercises, year),
    trip: findLongestTrip(events),
    nemesis: getNemesis(ofYear(gameLogs), countries),
    craving: getCraving(ofYear(subscriptions)),
    reminders: getReminders(ofYear(reminders), year),
  };
}
