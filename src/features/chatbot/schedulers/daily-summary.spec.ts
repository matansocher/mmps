import type { Bot } from 'grammy';
import { ObjectId } from 'mongodb';
import { getEventsForDate } from '@services/google-calendar';
import type { CalendarEvent } from '@services/google-calendar';
import { sendImageThenText, sendRichMessage } from '@services/telegram';
import { getTomorrowHourlyForecast } from '@services/weather';
import type { HourlyWeather, TomorrowForecast } from '@services/weather';
import { generateAgendaImage } from '@shared/agenda-image';
import { getPendingRemindersDueOnOrBefore, getRemindersCompletedBetween } from '@shared/reminders';
import type { Reminder } from '@shared/reminders';
import { getTodayExercise } from '@shared/trainer';
import type { Exercise } from '@shared/trainer';
import type { ChatbotService } from '../chatbot.service';
import { buildFrontPage } from './daily-front-page';
import { dailySummary } from './daily-summary';

const chatbotService = { recordProactiveMessage: vi.fn() } as unknown as ChatbotService;

vi.mock('@services/telegram', () => {
  const sendRichMessage = vi.fn();
  return {
    sendRichMessage,
    sendImageThenText: vi.fn(async (bot, chatId, { image, text }) => {
      if (typeof image === 'function') await image();
      await sendRichMessage(bot, chatId, text);
    }),
  };
});
vi.mock('@shared/agenda-image', () => ({ generateAgendaImage: vi.fn(() => Buffer.from('png')) }));
vi.mock('@services/weather', () => ({ getTomorrowHourlyForecast: vi.fn() }));
vi.mock('@services/google-calendar', () => ({ getEventsForDate: vi.fn() }));
vi.mock('@shared/reminders', () => ({ getPendingRemindersDueOnOrBefore: vi.fn(), getRemindersCompletedBetween: vi.fn() }));
vi.mock('@shared/trainer', () => ({ getTodayExercise: vi.fn() }));
vi.mock('./daily-front-page', () => ({ buildFrontPage: vi.fn() }));

const bot = { api: { sendMessage: vi.fn() } } as unknown as Bot;

function createHour(hour: number, temperature: number): HourlyWeather {
  return {
    time: `2026-08-16 ${String(hour).padStart(2, '0')}:00`,
    hour,
    temperature,
    feelsLike: temperature,
    condition: 'Sunny',
    conditionCode: 1000,
    humidity: 50,
    windSpeed: 10,
    chanceOfRain: 0,
    willItRain: false,
  };
}

function createForecast(): TomorrowForecast {
  return {
    location: 'Kfar Saba',
    coords: { lat: 32.17, lon: 34.9 },
    date: '2026-08-16',
    hourly: [createHour(10, 28), createHour(14, 31), createHour(18, 29), createHour(22, 24)],
  };
}

function createEvent(summary: string, location?: string): CalendarEvent {
  return {
    id: summary,
    summary,
    location,
    start: { dateTime: '2026-08-16T09:00:00+03:00' },
    end: { dateTime: '2026-08-16T10:00:00+03:00' },
  };
}

function createReminder(message: string, dueDate: string): Reminder {
  return {
    _id: new ObjectId(),
    chatId: 1,
    message,
    dueDate: new Date(dueDate),
    status: 'pending',
    createdAt: new Date(),
  };
}

function lastSentForm(): Record<string, unknown> {
  return (vi.mocked(sendRichMessage).mock.calls.at(-1)?.[3] ?? {}) as Record<string, unknown>;
}

function lastSentMessage(): string {
  return vi.mocked(sendRichMessage).mock.calls.at(-1)?.[2] ?? '';
}

describe('dailySummary()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CHATBOT_SUMMARY_LOCATION', 'Haifa');
    vi.mocked(getPendingRemindersDueOnOrBefore).mockResolvedValue([]);
    vi.mocked(getRemindersCompletedBetween).mockResolvedValue([]);
    vi.mocked(getTodayExercise).mockResolvedValue(null);
    vi.mocked(buildFrontPage).mockResolvedValue(null);
  });

  afterEach(() => vi.unstubAllEnvs());

  it('should still send the summary, without weather, when no city is configured', async () => {
    vi.stubEnv('CHATBOT_SUMMARY_LOCATION', '');
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Dentist')]);
    await dailySummary(bot, chatbotService);
    expect(getTomorrowHourlyForecast).not.toHaveBeenCalled();
    expect(lastSentMessage()).toContain('Not available');
    expect(lastSentMessage()).toContain('Dentist');
  });

  describe('front page', () => {
    beforeEach(() => {
      vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
      vi.mocked(getEventsForDate).mockImplementation(async (date) => (date ? [createEvent('Dentist')] : [createEvent('Standup')]));
    });

    it('should open the summary, above the full tables', async () => {
      vi.mocked(buildFrontPage).mockResolvedValue('📰 **The Daily You**');
      await dailySummary(bot, chatbotService);
      expect(lastSentMessage()).toMatch(/^📰 \*\*The Daily You\*\*\n\n\*\*🌤 Weather for tomorrow\*\*/);
      expect(lastSentMessage()).toContain('Dentist');
    });

    it('should be written from what happened today and what is planned tomorrow', async () => {
      vi.mocked(getRemindersCompletedBetween).mockResolvedValue([createReminder('Call mom', '2026-08-15T10:00:00Z')]);
      vi.mocked(getTodayExercise).mockResolvedValue({ chatId: 1 } as Exercise);

      await dailySummary(bot, chatbotService);

      expect(buildFrontPage).toHaveBeenCalledExactlyOnceWith({
        today: { events: [expect.objectContaining({ title: 'Standup' })], completedReminders: ['Call mom'], exercised: true },
        tomorrow: { events: [expect.objectContaining({ title: 'Dentist' })], weather: expect.arrayContaining([{ time: '10:00', temperature: 28, condition: 'Sunny', chanceOfRain: 0 }]) },
      });
    });

    it.each([
      { name: 'the model', fail: () => vi.mocked(buildFrontPage).mockRejectedValue(new Error('429')) },
      { name: 'reading today', fail: () => vi.mocked(getTodayExercise).mockRejectedValue(new Error('db down')) },
    ])('should send the usual summary when $name fails', async ({ fail }) => {
      fail();
      await dailySummary(bot, chatbotService);
      expect(lastSentMessage().startsWith('**🌤 Weather for tomorrow**')).toBe(true);
    });
  });

  it('should fetch weather and calendar in parallel', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([]);

    await dailySummary(bot, chatbotService);

    expect(getTomorrowHourlyForecast).toHaveBeenCalledTimes(1);
    expect(getEventsForDate).toHaveBeenCalledTimes(2); // tomorrow for the tables, today for the front page
  });

  it('should render the weather section as a table in the text message', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Standup')]);

    await dailySummary(bot, chatbotService);

    const message = lastSentMessage();
    expect(message).toContain('**🌤 Weather for tomorrow**\n\n| Time | Temp | Conditions |');
    expect(message).toContain('| 10:00 | 28°C | Sunny |');
    expect(message).toContain('| 22:00 | 24°C | Sunny |');
  });

  it('should send the weather section first in the text message', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Standup')]);

    await dailySummary(bot, chatbotService);

    expect(lastSentMessage().startsWith('**🌤 Weather for tomorrow**')).toBe(true);
  });

  it('should render the calendar section as a table', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Dentist', 'Weizmann 12')]);

    await dailySummary(bot, chatbotService);

    const message = lastSentMessage();
    expect(message).toContain('| Time | Event | Location |');
    expect(message).toContain('| 09:00-10:00 | Dentist | Weizmann 12 |');
  });

  it('should list a birthday once, in its own section and not in the calendar table', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Standup'), createEvent('Dana birthday')]);

    await dailySummary(bot, chatbotService);

    const message = lastSentMessage();
    expect(message).toContain('🎂 Dana birthday');
    expect(message.match(/Dana birthday/g)).toHaveLength(1);
    expect(message).toContain('| 09:00-10:00 | Standup |  |');
  });

  it('should omit the birthdays section when there are none', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Standup')]);

    await dailySummary(bot, chatbotService);

    expect(lastSentMessage()).not.toContain('Birthdays');
  });

  it('should not include a greeting or closing line', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Standup')]);

    await dailySummary(bot, chatbotService);

    const message = lastSentMessage();
    expect(message).not.toContain('Good night');
    expect(message.startsWith('**🌤 Weather for tomorrow**')).toBe(true);
  });

  it('should separate every section heading from its table with a blank line', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Standup'), createEvent('Dana birthday')]);

    await dailySummary(bot, chatbotService);

    const message = lastSentMessage();
    expect(message).toContain('**📅 Calendar**\n\n| Time |');
    expect(message).toContain('**🎉 Birthdays**\n\n- 🎂');
  });

  it('should render the weather table with all four summary hours', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([]);

    await dailySummary(bot, chatbotService);

    const message = lastSentMessage();
    expect(message).toContain('**🌤 Weather for tomorrow**\n\n| Time |');
    expect(message).toContain('| 10:00 | 28°C | Sunny |');
    expect(message).toContain('| 14:00 | 31°C | Sunny |');
    expect(message).toContain('| 18:00 | 29°C | Sunny |');
    expect(message).toContain('| 22:00 | 24°C | Sunny |');
  });

  it('should show the weather as not available when there is no forecast', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue({ ...createForecast(), hourly: [] });
    vi.mocked(getEventsForDate).mockResolvedValue([]);

    await dailySummary(bot, chatbotService);

    expect(lastSentMessage()).toContain('**🌤 Weather for tomorrow**\n\nNot available');
  });

  it('should keep a multi-line event location on a single table row', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Yoman', 'Zoom\nmeeting\n  id 123')]);

    await dailySummary(bot, chatbotService);

    expect(lastSentMessage()).toContain('| 09:00-10:00 | Yoman | Zoom meeting id 123 |');
  });

  it('should escape pipes coming from calendar text', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('BI weekly | backlog', 'Room | 2')]);

    await dailySummary(bot, chatbotService);

    expect(lastSentMessage()).toContain('| 09:00-10:00 | BI weekly \\| backlog | Room \\| 2 |');
  });

  it('should still send a summary when the forecast fails', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockRejectedValue(new Error('weather down'));
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Standup')]);

    await dailySummary(bot, chatbotService);

    expect(vi.mocked(sendRichMessage).mock.calls[0][2]).toContain('Not available');
    expect(lastSentMessage()).toContain('Standup');
  });

  it('should render unfinished reminders as a table', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([]);
    vi.mocked(getPendingRemindersDueOnOrBefore).mockResolvedValue([createReminder('Call plumber', '2026-08-16T09:00:00+03:00')]);

    await dailySummary(bot, chatbotService);

    const message = lastSentMessage();
    expect(message).toContain('**⏰ Unfinished reminders**\n\n| Due | Reminder |');
    expect(message).toContain('| 2026-08-16 09:00 | Call plumber |');
  });

  it('should not attach an inline keyboard even when there are reminders', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([]);
    vi.mocked(getPendingRemindersDueOnOrBefore).mockResolvedValue([createReminder('Call plumber', '2026-08-16T09:00:00+03:00')]);

    await dailySummary(bot, chatbotService);

    expect(lastSentForm().reply_markup).toBeUndefined();
  });

  it('should not attach an inline keyboard when there are no reminders', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([]);
    vi.mocked(getPendingRemindersDueOnOrBefore).mockResolvedValue([]);

    await dailySummary(bot, chatbotService);

    expect(lastSentForm().reply_markup).toBeUndefined();
  });

  it('should omit the reminders section when there are none', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([]);
    vi.mocked(getPendingRemindersDueOnOrBefore).mockResolvedValue([]);

    await dailySummary(bot, chatbotService);

    expect(lastSentMessage()).not.toContain('Unfinished reminders');
  });

  it('should escape pipes coming from reminder text', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([]);
    vi.mocked(getPendingRemindersDueOnOrBefore).mockResolvedValue([createReminder('Buy milk | eggs', '2026-08-16T09:00:00+03:00')]);

    await dailySummary(bot, chatbotService);

    expect(lastSentMessage()).toContain('| 2026-08-16 09:00 | Buy milk \\| eggs |');
  });

  it('should still send a summary when fetching reminders fails', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Standup')]);
    vi.mocked(getPendingRemindersDueOnOrBefore).mockRejectedValue(new Error('mongo down'));

    await dailySummary(bot, chatbotService);

    const message = lastSentMessage();
    expect(message).toContain('Standup');
    expect(message).not.toContain('Unfinished reminders');
  });

  it("should send tomorrow's agenda image before the text when there are events", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-15T20:00:00Z'));
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([createEvent('Dentist', 'Weizmann 12'), createEvent('Dana birthday')]);

    await dailySummary(bot, chatbotService);
    vi.useRealTimers();

    expect(getEventsForDate).toHaveBeenCalledWith(new Date('2026-08-15T21:00:00Z'));

    expect(sendImageThenText).toHaveBeenCalledWith(bot, expect.any(Number), expect.objectContaining({ fileName: 'daily-agenda.png', text: lastSentMessage() }));
    expect(generateAgendaImage).toHaveBeenCalledWith(
      [
        { title: 'Dentist', start: '2026-08-16T09:00:00+03:00', end: '2026-08-16T10:00:00+03:00', allDay: false, location: 'Weizmann 12' },
        { title: 'Dana birthday', start: '2026-08-16T09:00:00+03:00', end: '2026-08-16T10:00:00+03:00', allDay: false, location: undefined },
      ],
      { language: 'en', days: ['2026-08-16'] },
    );
  });

  it('should not build an agenda image when nothing is scheduled', async () => {
    vi.mocked(getTomorrowHourlyForecast).mockResolvedValue(createForecast());
    vi.mocked(getEventsForDate).mockResolvedValue([]);

    await dailySummary(bot, chatbotService);

    expect(generateAgendaImage).not.toHaveBeenCalled();
    expect(lastSentMessage()).toContain('Nothing scheduled');
  });
});
