import { addDays, format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import type { Bot } from 'grammy';
import { DEFAULT_TIMEZONE, MY_USER_ID } from '@core/config';
import { getErrorMessage, getStartOfDay, Logger } from '@core/utils';
import { getEventsForDate } from '@services/google-calendar';
import type { CalendarEvent } from '@services/google-calendar';
import { sendImageThenText } from '@services/telegram';
import { getTomorrowHourlyForecast } from '@services/weather';
import type { HourlyWeather, TomorrowForecast } from '@services/weather';
import { generateAgendaImage } from '@shared/agenda-image';
import { getPendingRemindersDueOnOrBefore, getRemindersCompletedBetween } from '@shared/reminders';
import type { Reminder } from '@shared/reminders';
import { getTodayExercise } from '@shared/trainer';
import { getSummaryLocation } from '../chatbot.config';
import type { ChatbotService } from '../chatbot.service';
import { buildFrontPage, type FrontPageData } from './daily-front-page';
import { formatEventTime } from './utils/events';

const logger = new Logger('chatbot:scheduler:daily-summary');

const SUMMARY_HOURS = [10, 14, 18, 22];

function isBirthday(event: CalendarEvent): boolean {
  return event.summary.toLowerCase().includes('birthday');
}

// Table cells take inline content only, so collapse whitespace and escape pipes.
function cell(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
}

function pickSummaryHours(hourly: ReadonlyArray<HourlyWeather>): HourlyWeather[] {
  return SUMMARY_HOURS.map((hour) => hourly.find((entry) => entry.hour === hour)).filter((entry): entry is HourlyWeather => !!entry);
}

function buildWeatherTable(hourly: ReadonlyArray<HourlyWeather>): string {
  const rows = pickSummaryHours(hourly).map((entry) => `| ${String(entry.hour).padStart(2, '0')}:00 | ${Math.round(entry.temperature)}°C | ${cell(entry.condition)} |`);

  if (!rows.length) {
    return ['**🌤 Weather for tomorrow**', '', 'Not available'].join('\n');
  }
  return ['**🌤 Weather for tomorrow**', '', '| Time | Temp | Conditions |', '|:-----|-----:|:-----------|', ...rows].join('\n');
}

function buildCalendarTable(events: CalendarEvent[]): string {
  if (!events.length) {
    return ['**📅 Calendar**', '', 'Nothing scheduled'].join('\n');
  }
  const rows = events.map((event) => `| ${formatEventTime(event)} | ${cell(event.summary)} | ${cell(event.location ?? '')} |`);
  return ['**📅 Calendar**', '', '| Time | Event | Location |', '|:-----|:------|:---------|', ...rows].join('\n');
}

function buildBirthdaysSection(events: CalendarEvent[]): string | null {
  const birthdays = events.filter(isBirthday);
  if (!birthdays.length) {
    return null;
  }
  return ['**🎉 Birthdays**', '', ...birthdays.map((event) => `- 🎂 ${cell(event.summary)}`)].join('\n');
}

// Birthdays are kept in the image as all-day items; the text below still has the full tables.
function buildAgendaImage(events: CalendarEvent[]): Buffer | null {
  if (!events.length) {
    return null;
  }
  const tomorrow = format(addDays(toZonedTime(new Date(), DEFAULT_TIMEZONE), 1), 'yyyy-MM-dd');
  const agendaEvents = events.flatMap((event) => {
    const start = event.start.dateTime || event.start.date;
    if (!start) return [];
    return { title: event.summary, start, end: event.end?.dateTime || event.end?.date || undefined, allDay: !event.start.dateTime, location: event.location };
  });
  return generateAgendaImage(agendaEvents, { language: 'en', days: [tomorrow] });
}

function formatReminderDueDate(dueDate: Date): string {
  return format(toZonedTime(dueDate, DEFAULT_TIMEZONE), 'yyyy-MM-dd HH:mm');
}

function buildRemindersSection(reminders: Reminder[]): string | null {
  if (!reminders.length) {
    return null;
  }
  const rows = reminders.map((reminder) => `| ${formatReminderDueDate(reminder.dueDate)} | ${cell(reminder.message)} |`);
  return ['**⏰ Unfinished reminders**', '', '| Due | Reminder |', '|:----|:---------|', ...rows].join('\n');
}

const toFrontPageEvents = (events: CalendarEvent[]) => events.map((event) => ({ title: event.summary, time: formatEventTime(event) }));

async function getToday(): Promise<FrontPageData['today']> {
  const [events, completedReminders, exercise] = await Promise.all([
    getEventsForDate(),
    getRemindersCompletedBetween(MY_USER_ID, getStartOfDay(), getStartOfDay(new Date(), 1)),
    getTodayExercise(MY_USER_ID),
  ]);
  return { events: toFrontPageEvents(events), completedReminders: completedReminders.map(({ message }) => message), exercised: !!exercise };
}

// The page is a bonus on top of the summary, so a failure only drops it.
async function createFrontPage(tomorrowEvents: CalendarEvent[], hourly: ReadonlyArray<HourlyWeather>): Promise<string | null> {
  try {
    const weather = pickSummaryHours(hourly).map(({ hour, temperature, condition, chanceOfRain }) => ({ time: `${hour}:00`, temperature: Math.round(temperature), condition, chanceOfRain }));
    return await buildFrontPage({ today: await getToday(), tomorrow: { events: toFrontPageEvents(tomorrowEvents), weather } });
  } catch (err) {
    logger.error(`Failed to write the front page: ${getErrorMessage(err)}`);
    return null;
  }
}

async function getForecast(): Promise<TomorrowForecast | null> {
  try {
    return await getTomorrowHourlyForecast(getSummaryLocation());
  } catch (err) {
    logger.error(`Failed to fetch tomorrow's forecast: ${getErrorMessage(err)}`);
    return null;
  }
}

export async function dailySummary(bot: Bot, chatbotService: ChatbotService): Promise<void> {
  try {
    const [forecast, events, reminders] = await Promise.all([
      getForecast(),
      getEventsForDate(getStartOfDay(new Date(), 1)),
      getPendingRemindersDueOnOrBefore(MY_USER_ID, new Date()).catch((err) => {
        logger.error(`Failed to fetch unfinished reminders: ${getErrorMessage(err)}`);
        return [] as Reminder[];
      }),
    ]);

    const frontPage = await createFrontPage(events, forecast?.hourly ?? []);
    // Birthdays get their own section, so they are dropped from the calendar table to avoid listing them twice.
    const sections = [
      frontPage,
      buildWeatherTable(forecast?.hourly ?? []),
      buildCalendarTable(events.filter((event) => !isBirthday(event))),
      buildBirthdaysSection(events),
      buildRemindersSection(reminders),
    ];
    const message = sections.filter(Boolean).join('\n\n');
    if (message) {
      await sendImageThenText(bot, MY_USER_ID, { image: () => buildAgendaImage(events), fileName: 'daily-agenda.png', text: message });
      await chatbotService.recordProactiveMessage(MY_USER_ID, message, 'daily-summary');
    }
  } catch (err) {
    await bot.api.sendMessage(MY_USER_ID, '⚠️ Failed to create your nightly summary.').catch(() => {});
    logger.error(`Failed to generate/send daily summary: ${getErrorMessage(err)}`);
  }
}
