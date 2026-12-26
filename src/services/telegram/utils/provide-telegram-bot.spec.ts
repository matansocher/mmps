import type { TelegramBotConfig } from '../types';

const { setMyCommands, start, run, runnerStop, sequentialize } = vi.hoisted(() => ({
  setMyCommands: vi.fn(),
  start: vi.fn(),
  run: vi.fn(),
  runnerStop: vi.fn(),
  sequentialize: vi.fn(() => 'sequentialize-middleware'),
}));

vi.mock('@grammyjs/hydrate', () => ({ hydrate: vi.fn(() => vi.fn()) }));
vi.mock('@grammyjs/runner', () => ({ run, sequentialize }));
vi.mock('grammy', () => ({
  Bot: class {
    use = vi.fn();
    catch = vi.fn();
    api = { setMyCommands, config: { use: vi.fn() } };
    start = start;
    stop = vi.fn();
  },
}));

const BOT_CONFIG = {
  id: 'TEST',
  name: 'Test Bot',
  token: 'TEST_TELEGRAM_BOT_TOKEN',
  forceLocal: true,
  commands: { a: { command: '/a', description: 'd' } },
} as unknown as TelegramBotConfig;

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('provideTelegramBot()', () => {
  const unhandled = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    setMyCommands.mockReset();
    start.mockReset();
    run.mockReset();
    runnerStop.mockReset();
    unhandled.mockReset();
    process.env.TEST_TELEGRAM_BOT_TOKEN = 'token';
    process.on('unhandledRejection', unhandled);
  });

  afterEach(() => {
    process.off('unhandledRejection', unhandled);
    delete process.env.TEST_TELEGRAM_BOT_TOKEN;
  });

  it('should contain setMyCommands and polling rejections instead of leaking them to the process', async () => {
    setMyCommands.mockRejectedValue(new Error('401 Unauthorized'));
    start.mockRejectedValue(new Error('409 Conflict'));
    const { provideTelegramBot } = await import('./provide-telegram-bot');

    provideTelegramBot(BOT_CONFIG);
    await flush();

    expect(setMyCommands).toHaveBeenCalledWith([{ command: 'a', description: 'd' }]);
    expect(start).toHaveBeenCalledTimes(1);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('should memoize the bot and start polling only once', async () => {
    setMyCommands.mockResolvedValue(true);
    start.mockReturnValue(new Promise(() => {}));
    const { provideTelegramBot } = await import('./provide-telegram-bot');

    expect(provideTelegramBot(BOT_CONFIG)).toBe(provideTelegramBot(BOT_CONFIG));
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('should handle updates concurrently with the runner when enabled', async () => {
    setMyCommands.mockResolvedValue(true);
    run.mockReturnValue({ task: () => Promise.reject(new Error('409 Conflict')), isRunning: () => true, stop: runnerStop });
    const { provideTelegramBot, stopAllTelegramBots } = await import('./provide-telegram-bot');

    const bot = provideTelegramBot({ ...BOT_CONFIG, concurrentUpdates: true });
    await flush();

    expect(bot.use).toHaveBeenNthCalledWith(1, 'sequentialize-middleware');
    expect(run).toHaveBeenCalledWith(bot);
    expect(start).not.toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();

    await stopAllTelegramBots();
    expect(runnerStop).toHaveBeenCalledTimes(1);
  });

  it.each([
    { concurrentUpdates: false, poll: start, args: [{ allowed_updates: ['message'] }] },
    { concurrentUpdates: true, poll: run, args: [expect.anything(), { runner: { fetch: { allowed_updates: ['message'] } } }] },
  ])('should ask for the configured update types when concurrentUpdates=$concurrentUpdates', async ({ concurrentUpdates, poll, args }) => {
    setMyCommands.mockResolvedValue(true);
    start.mockReturnValue(new Promise(() => {}));
    run.mockReturnValue({ task: () => new Promise(() => {}), isRunning: () => true, stop: runnerStop });
    const { provideTelegramBot } = await import('./provide-telegram-bot');

    provideTelegramBot({ ...BOT_CONFIG, concurrentUpdates, allowedUpdates: ['message'] });

    expect(poll).toHaveBeenCalledExactlyOnceWith(...args);
  });

  describe('polling conflicts (409)', () => {
    const conflict = Object.assign(new Error('409: Conflict: terminated by other getUpdates request'), { error_code: 409 });

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should restart polling after a conflict until it succeeds', async () => {
      setMyCommands.mockResolvedValue(true);
      start.mockRejectedValueOnce(conflict).mockReturnValue(new Promise(() => {}));
      const { provideTelegramBot } = await import('./provide-telegram-bot');

      provideTelegramBot(BOT_CONFIG);
      await vi.advanceTimersByTimeAsync(5000);

      expect(start).toHaveBeenCalledTimes(2);
    });

    it('should restart the runner after a conflict', async () => {
      setMyCommands.mockResolvedValue(true);
      run
        .mockReturnValueOnce({ task: () => Promise.reject(conflict), isRunning: () => false, stop: runnerStop })
        .mockReturnValue({ task: () => new Promise(() => {}), isRunning: () => true, stop: runnerStop });
      const { provideTelegramBot, stopAllTelegramBots } = await import('./provide-telegram-bot');

      provideTelegramBot({ ...BOT_CONFIG, concurrentUpdates: true });
      await vi.advanceTimersByTimeAsync(5000);

      expect(run).toHaveBeenCalledTimes(2);
      await stopAllTelegramBots();
      expect(runnerStop).toHaveBeenCalledTimes(1);
    });

    it('should give up after the retry limit', async () => {
      setMyCommands.mockResolvedValue(true);
      start.mockRejectedValue(conflict);
      const { provideTelegramBot } = await import('./provide-telegram-bot');

      provideTelegramBot(BOT_CONFIG);
      await vi.advanceTimersByTimeAsync(5000 * 20);

      expect(start).toHaveBeenCalledTimes(13);
    });

    it('should not retry other errors', async () => {
      setMyCommands.mockResolvedValue(true);
      start.mockRejectedValue(Object.assign(new Error('401: Unauthorized'), { error_code: 401 }));
      const { provideTelegramBot } = await import('./provide-telegram-bot');

      provideTelegramBot(BOT_CONFIG);
      await vi.advanceTimersByTimeAsync(5000 * 2);

      expect(start).toHaveBeenCalledTimes(1);
    });

    it('should not retry once the bots are stopping', async () => {
      setMyCommands.mockResolvedValue(true);
      const polling: { reject?: (err: unknown) => void } = {};
      start.mockReturnValue(new Promise((_, reject) => (polling.reject = reject)));
      const { provideTelegramBot, stopAllTelegramBots } = await import('./provide-telegram-bot');

      provideTelegramBot(BOT_CONFIG);
      await stopAllTelegramBots();
      polling.reject?.(conflict);
      await vi.advanceTimersByTimeAsync(5000 * 2);

      expect(start).toHaveBeenCalledTimes(1);
    });
  });

  it('should key sequential processing by chat', async () => {
    setMyCommands.mockResolvedValue(true);
    const { provideTelegramBot } = await import('./provide-telegram-bot');
    run.mockReturnValue({ task: () => new Promise(() => {}), isRunning: () => false, stop: runnerStop });

    provideTelegramBot({ ...BOT_CONFIG, concurrentUpdates: true });
    const constraint = (sequentialize.mock.calls.at(-1) as unknown[])[0] as (ctx: unknown) => string | undefined;

    expect(constraint({ chat: { id: 42 } })).toEqual('42');
    expect(constraint({})).toBeUndefined();
  });
});
