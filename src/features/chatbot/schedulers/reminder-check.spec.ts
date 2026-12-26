import type { Bot } from 'grammy';
import { ObjectId } from 'mongodb';
import { claimReminderForSending, getDueReminders, markReminderNotified, releaseReminderClaim, type Reminder } from '@shared/reminders';
import type { ChatbotService } from '../chatbot.service';
import { addOpenChatButtons } from '../whatsapp-suggestions';
import { reminderCheck, sendDueReminders } from './reminder-check';

vi.mock('@shared/reminders', () => ({
  claimReminderForSending: vi.fn(),
  getDueReminders: vi.fn(),
  markReminderNotified: vi.fn(),
  reactivateSnoozedReminders: vi.fn(),
  releaseReminderClaim: vi.fn(),
}));
vi.mock('../whatsapp-suggestions', () => ({ addOpenChatButtons: vi.fn(), closeAnsweredReminders: vi.fn() }));

function reminder(message: string): Reminder {
  return { _id: new ObjectId(), chatId: 7, message, dueDate: new Date('2026-12-21T18:00:00Z'), status: 'pending', createdAt: new Date('2026-12-20T10:00:00Z') };
}

describe('sendDueReminders()', () => {
  const sendMessage = vi.fn();
  const recordProactiveMessage = vi.fn();
  const bot = { api: { sendMessage } } as unknown as Bot;
  const chatbotService = { recordProactiveMessage } as unknown as ChatbotService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(claimReminderForSending).mockResolvedValue(true);
    sendMessage.mockResolvedValue({ message_id: 99 });
  });

  it('should send each due reminder and offer chat buttons after all of them are out', async () => {
    const due = [reminder('Call Dana'), reminder('Pay rent')];
    vi.mocked(getDueReminders).mockResolvedValue(due);

    await sendDueReminders(bot, chatbotService);

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[0][1]).toEqual('🔔 *תזכורת*\nCall Dana\n_מועד: יום שני, 21 בדצמבר, 20:00_');
    expect(recordProactiveMessage).toHaveBeenCalledTimes(2);
    expect(addOpenChatButtons).toHaveBeenCalledWith(bot, due[1], 99);
  });

  it('should send every reminder before recording any of them in the chat memory', async () => {
    vi.mocked(getDueReminders).mockResolvedValue([reminder('Call Dana'), reminder('Pay rent')]);

    await sendDueReminders(bot, chatbotService);

    const lastSend = Math.max(...sendMessage.mock.invocationCallOrder);
    expect(Math.min(...recordProactiveMessage.mock.invocationCallOrder)).toBeGreaterThan(lastSend);
  });

  it('should skip a reminder another check already claimed', async () => {
    vi.mocked(getDueReminders).mockResolvedValue([reminder('Call Dana')]);
    vi.mocked(claimReminderForSending).mockResolvedValue(false);

    await sendDueReminders(bot, chatbotService);

    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should mark a reminder as sent only after Telegram accepted it', async () => {
    vi.mocked(getDueReminders).mockResolvedValue([reminder('Call Dana')]);

    await sendDueReminders(bot, chatbotService);

    expect(vi.mocked(markReminderNotified).mock.invocationCallOrder[0]).toBeGreaterThan(sendMessage.mock.invocationCallOrder[0]);
  });

  it('should release a reminder that failed to send, keep sending the rest, then throw so the job retries', async () => {
    const due = [reminder('Call Dana'), reminder('Pay rent')];
    vi.mocked(getDueReminders).mockResolvedValue(due);
    sendMessage.mockRejectedValueOnce(new Error('telegram down'));

    await expect(sendDueReminders(bot, chatbotService)).rejects.toThrow('Failed to send 1 of 2');

    expect(releaseReminderClaim).toHaveBeenCalledExactlyOnceWith(due[0]._id, 7);
    expect(markReminderNotified).toHaveBeenCalledExactlyOnceWith(due[1]._id, 7);
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(addOpenChatButtons).toHaveBeenCalledExactlyOnceWith(bot, due[1], 99);
  });
});

describe('reminderCheck()', () => {
  it('should log instead of throwing when a reminder failed to send', async () => {
    vi.mocked(getDueReminders).mockResolvedValue([reminder('Call Dana')]);
    vi.mocked(claimReminderForSending).mockResolvedValue(true);
    const bot = { api: { sendMessage: vi.fn().mockRejectedValue(new Error('telegram down')) } } as unknown as Bot;

    await expect(reminderCheck(bot, { recordProactiveMessage: vi.fn() } as unknown as ChatbotService)).resolves.toBeUndefined();
  });
});
