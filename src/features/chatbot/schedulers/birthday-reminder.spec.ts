import { Bot } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getEventsForDate } from '@services/google-calendar';
import { sendShortenedMessage } from '@services/telegram';
import type { ChatbotService } from '../chatbot.service';
import { birthdayReminder } from './birthday-reminder';

vi.mock('@services/telegram', () => ({ sendShortenedMessage: vi.fn() }));
vi.mock('@services/google-calendar', () => ({ getEventsForDate: vi.fn() }));

describe('birthdayReminder()', () => {
  it('should send and record the usual reminder without an inline keyboard', async () => {
    const bot = new Bot('123:test');
    const recordProactiveMessage = vi.fn<ChatbotService['recordProactiveMessage']>();
    vi.mocked(getEventsForDate).mockResolvedValue([{ id: 'birthday', summary: 'Dana birthday', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } }]);

    await birthdayReminder(bot, { recordProactiveMessage });

    const message = "🎉 Birthday reminder!\n\n🎂 Dana birthday\n\nDon't forget to congratulate!";
    expect(sendShortenedMessage).toHaveBeenCalledWith(bot, MY_USER_ID, message, { parse_mode: 'Markdown' });
    expect(recordProactiveMessage).toHaveBeenCalledWith(MY_USER_ID, message, 'birthday-reminder');
  });
});
