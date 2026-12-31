import { fromZonedTime } from 'date-fns-tz';
import { type Bot, InlineKeyboard } from 'grammy';
import { DEFAULT_TIMEZONE, MMPS_BASE_URL, MY_USER_ID } from '@core/config';
import { getDateString } from '@core/utils';
import { listEvents } from '@services/google-calendar';
import { getRemindersByUser } from '@shared/reminders';
import { getExercises } from '@shared/trainer';
import { getSubscriptionsByChatId } from '@shared/wolt';
import { getAllCountries, getUserGameLogs } from '@shared/worldly';
import { sendCelebration } from '../celebration';
import { writeWrappedCopy } from './copy';
import { buildWrappedStats } from './stats';
import type { WrappedEvent } from './trip';
import type { WrappedExtras, WrappedStory } from './types';
import { getWrappedExtras, getWrappedStory, saveWrappedStory } from './wrapped.repository';

export const WRAPPED_APP_URL = `${MMPS_BASE_URL}/wrapped/`;

const MAX_EVENTS = 2500; // the most Google Calendar returns in one page
const FOOTBALL_EVENT = /⚽/u;

// December belongs to the year that is ending; any other month looks back at the previous one.
export function getWrappedYear(now: Date = new Date()): number {
  const [year, month] = getDateString(now).split('-').map(Number);
  return month === 12 ? year : year - 1;
}

async function getYearEvents(year: number): Promise<WrappedEvent[]> {
  const events = await listEvents({
    timeMin: fromZonedTime(`${year}-01-01T00:00:00`, DEFAULT_TIMEZONE).toISOString(),
    timeMax: fromZonedTime(`${year + 1}-01-01T00:00:00`, DEFAULT_TIMEZONE).toISOString(),
    maxResults: MAX_EVENTS,
  });
  return events.flatMap(({ summary, start }) => {
    const startsAt = start?.dateTime ?? start?.date;
    return summary && startsAt ? [{ title: summary, start: new Date(startsAt) }] : [];
  });
}

// The calendar is the owner's own, so the story is only ever built for the owner.
export async function buildWrappedStory(year: number): Promise<WrappedStory> {
  const [exercises, reminders, gameLogs, countries, subscriptions, events, { facts = [], ...extras }] = await Promise.all([
    getExercises(MY_USER_ID),
    getRemindersByUser(MY_USER_ID, true),
    getUserGameLogs(MY_USER_ID),
    getAllCountries(),
    getSubscriptionsByChatId(MY_USER_ID),
    getYearEvents(year),
    getWrappedExtras(MY_USER_ID, year),
  ]);
  const { trip, ...stats } = buildWrappedStats({ year, exercises, reminders, gameLogs, countries, subscriptions, events });

  const isDuringTrip = (date: Date) => trip !== null && getDateString(date) >= trip.startDate && getDateString(date) <= trip.endDate;
  const tripNotes = [
    ...events.filter(({ title, start }) => isDuringTrip(start) && !FOOTBALL_EVENT.test(title)).map(({ title }) => title),
    ...reminders.filter(({ dueDate }) => isDuringTrip(dueDate)).map(({ message }) => message),
  ];
  const { tripTitle, tripHighlights, ...copy } = await writeWrappedCopy({ ...stats, trip }, [...new Set(tripNotes)], facts);

  return { ...stats, ...copy, trip: trip && { ...trip, title: tripTitle, highlights: tripHighlights }, extras };
}

let pendingStory: Promise<WrappedStory> | undefined;

async function createStory(year: number): Promise<WrappedStory> {
  const story = await buildWrappedStory(year);
  await saveWrappedStory(MY_USER_ID, story);
  return story;
}

async function getExtrasForApp(year: number): Promise<WrappedStory['extras']> {
  const { facts: _facts, ...extras }: WrappedExtras = await getWrappedExtras(MY_USER_ID, year);
  return extras;
}

// The numbers and texts are saved once, so they are the same on every open. The extras are always read fresh, so an edit shows without a rebuild. Parallel first opens share one build.
export async function getOrCreateWrappedStory(): Promise<WrappedStory> {
  const year = getWrappedYear();
  const [saved, extras] = await Promise.all([getWrappedStory(MY_USER_ID, year), getExtrasForApp(year)]);
  if (saved) return { ...saved, extras };
  pendingStory ??= createStory(year).finally(() => {
    pendingStory = undefined;
  });
  return pendingStory;
}

export function buildWrappedKeyboard(): InlineKeyboard {
  return new InlineKeyboard().webApp('🎬 להקרנת הבכורה', WRAPPED_APP_URL);
}

export async function sendYearlyWrapped(bot: Bot): Promise<void> {
  const { year } = await createStory(getWrappedYear());
  await sendCelebration(bot, MY_USER_ID, `🎬 ${year} שלך מוכנה להקרנה.\n\nכדאי להדליק סאונד: את הפסקול כתבת אתה, בלי לדעת.`, { reply_markup: buildWrappedKeyboard() });
}
