import { Bot } from 'grammy';
import { ObjectId } from 'mongodb';
import { MY_USER_ID } from '@core/config';
import { sendShortenedMessage } from '@services/telegram';
import { getTodayEvents } from '@shared/calendar-events';
import type { ChatbotService } from '../chatbot.service';
import { birthdayReminder } from './birthday-reminder';

vi.mock('@services/telegram', () => ({ sendShortenedMessage: vi.fn() }));
vi.mock('@shared/calendar-events', () => ({ getTodayEvents: vi.fn() }));

describe('birthdayReminder()', () => {
  it('should send and record the usual reminder without an inline keyboard', async () => {
    const bot = new Bot('123:test');
    const recordProactiveMessage = vi.fn();
    const chatbotService = { recordProactiveMessage } as ChatbotService;
    const now = new Date();
    vi.mocked(getTodayEvents).mockResolvedValue([
      { _id: new ObjectId(), googleEventId: 'birthday', summary: 'Dana birthday', start: { date: '2026-12-03' }, end: { date: '2026-12-04' }, createdAt: now, updatedAt: now },
    ]);

    await birthdayReminder(bot, chatbotService);

    const message = "🎉 Birthday reminder!\n\n🎂 Dana birthday\n\nDon't forget to congratulate!";
    expect(sendShortenedMessage).toHaveBeenCalledWith(bot, MY_USER_ID, message, { parse_mode: 'Markdown' });
    expect(recordProactiveMessage).toHaveBeenCalledWith(MY_USER_ID, message, 'birthday-reminder');
  });
});
