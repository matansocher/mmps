import { Bot } from 'grammy';
import type { Update, UserFromGetMe } from 'grammy/types';
import { initChilli } from './chilli.init';

const { OWNER_ID, WIFE_ID, provideTelegramBot, processMessage } = vi.hoisted(() => ({ OWNER_ID: 1, WIFE_ID: 2, provideTelegramBot: vi.fn(), processMessage: vi.fn() }));

vi.mock('@core/config', async (importOriginal) => ({ ...(await importOriginal<object>()), MY_USER_ID: OWNER_ID, WIFE_USER_ID: WIFE_ID }));
vi.mock('@services/telegram', async (importOriginal) => ({ ...(await importOriginal<object>()), provideTelegramBot }));
vi.mock('@services/notifier', () => ({ notify: vi.fn() }));
vi.mock('./chilli.service', () => ({
  ChilliService: class {
    processMessage = processMessage;
  },
}));

describe('initChilli()', () => {
  test.each([
    { name: 'answer the owner', userId: OWNER_ID, expectedCalls: 1 },
    { name: 'answer the wife', userId: WIFE_ID, expectedCalls: 1 },
    { name: 'ignore anyone else', userId: 3, expectedCalls: 0 },
  ])('should $name', async ({ userId, expectedCalls }) => {
    processMessage.mockReset().mockResolvedValue('מה');
    const apiCall = vi.fn();
    const bot = new Bot('token', { botInfo: { id: 99, is_bot: true, first_name: 'Chilli', username: 'chilli_bot' } as UserFromGetMe });
    bot.api.config.use(async (_prev, method) => {
      apiCall(method);
      return { ok: true, result: true as never };
    });
    provideTelegramBot.mockReturnValue(bot);
    await initChilli();

    const update: Update = {
      update_id: 1,
      message: { message_id: 1, date: 0, text: 'hi', chat: { id: userId, type: 'private', first_name: 'A' }, from: { id: userId, is_bot: false, first_name: 'A' } },
    };
    await bot.handleUpdate(update);

    expect(processMessage).toHaveBeenCalledTimes(expectedCalls);
    expect(apiCall.mock.calls.length > 0).toEqual(expectedCalls > 0);
  });
});
