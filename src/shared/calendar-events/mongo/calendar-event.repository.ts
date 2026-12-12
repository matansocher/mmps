import { toDate } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getMongoCollection } from '@core/mongo';
import { getDateString, getStartOfDay } from '@core/utils';
import type { CalendarEvent, CreateCalendarEventData, UpsertCalendarEventsResult } from '../types';
import { DB_NAME } from './constants';

const getCollection = () => getMongoCollection<CalendarEvent>(DB_NAME, 'Events');

export async function upsertCalendarEvents(events: CreateCalendarEventData[]): Promise<UpsertCalendarEventsResult> {
  const collection = getCollection();
  const now = new Date();

  let inserted = 0;
  let updated = 0;

  for (const event of events) {
    const result = await collection.updateOne(
      { googleEventId: event.googleEventId },
      {
        $set: {
          summary: event.summary,
          description: event.description,
          location: event.location,
          start: event.start,
          end: event.end,
          updatedAt: now,
        },
        $setOnInsert: {
          googleEventId: event.googleEventId,
          createdAt: now,
        },
      },
      { upsert: true },
    );

    if (result.upsertedCount > 0) {
      inserted++;
    } else if (result.modifiedCount > 0) {
      updated++;
    }
  }

  return { inserted, updated, total: events.length };
}

// An event time without an offset is local to the event's own timezone.
function getStartTime({ start }: CalendarEvent): number {
  return toDate(start.dateTime ?? '', { timeZone: start.timeZone ?? DEFAULT_TIMEZONE }).getTime();
}

export async function getEventsForDate(date: Date = new Date()): Promise<CalendarEvent[]> {
  const dayStart = getStartOfDay(date).getTime();
  const dayEnd = getStartOfDay(date, 1).getTime();

  // Times are stored as text with any UTC offset, so the same instant can be written with the
  // previous or the next date. Query a day wider on each side, then compare the actual instants.
  const from = getDateString(getStartOfDay(date, -1));
  const to = getDateString(getStartOfDay(date, 2));
  const events = await getCollection()
    .find({ $or: [{ 'start.dateTime': { $gte: `${from}T00:00:00`, $lt: `${to}T00:00:00` } }, { 'start.date': getDateString(date) }] })
    .toArray();

  const allDayEvents = events.filter(({ start }) => !start.dateTime);
  const timedEvents = events
    .filter(({ start }) => start.dateTime)
    .map((event) => ({ event, startTime: getStartTime(event) }))
    .filter(({ startTime }) => startTime >= dayStart && startTime < dayEnd)
    .sort((a, b) => a.startTime - b.startTime)
    .map(({ event }) => event);
  return [...allDayEvents, ...timedEvents];
}

export async function getTodayEvents(): Promise<CalendarEvent[]> {
  return getEventsForDate(new Date());
}

export async function getTomorrowEvents(): Promise<CalendarEvent[]> {
  return getEventsForDate(getStartOfDay(new Date(), 1));
}

export async function getEventByGoogleId(googleEventId: string): Promise<CalendarEvent | null> {
  const collection = getCollection();
  return collection.findOne({ googleEventId });
}

export async function deleteEventByGoogleId(googleEventId: string): Promise<boolean> {
  const collection = getCollection();
  const result = await collection.deleteOne({ googleEventId });
  return result.deletedCount > 0;
}
