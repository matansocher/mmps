import type { Bot } from 'grammy';
import type { Job } from '@core/queue';
import { sendRichMessage } from '@services/telegram';
import type { ChatbotService } from '../chatbot.service';
import { createTelegramMessageHandler } from './telegram-message';

vi.mock('@services/telegram', () => ({ sendRichMessage: vi.fn() }));

describe('createTelegramMessageHandler()', () => {
  const bot = {} as Bot;
  const recordProactiveMessage = vi.fn();
  const { run } = createTelegramMessageHandler(bot, { recordProactiveMessage } as unknown as ChatbotService);
  const payload = { chatId: 1, replyToMessageId: 2, text: 'hi', source: 'video summary', untrusted: true };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('should reply to the original message and remember it', async () => {
    await run(payload, {} as Job);

    expect(sendRichMessage).toHaveBeenCalledWith(bot, 1, 'hi', { reply_parameters: { message_id: 2, allow_sending_without_reply: true } });
    expect(recordProactiveMessage).toHaveBeenCalledWith(1, 'hi', 'video summary', { untrusted: true });
  });

  it('should not wait for the memory write, which can wait for a running turn', async () => {
    recordProactiveMessage.mockReturnValue(new Promise(() => {}));

    await expect(run(payload, {} as Job)).resolves.toBeUndefined();
  });

  it('should fail the job when the message was not sent', async () => {
    vi.mocked(sendRichMessage).mockRejectedValue(new Error('telegram down'));

    await expect(run(payload, {} as Job)).rejects.toThrow('telegram down');
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });
});
