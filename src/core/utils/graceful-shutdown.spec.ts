const { calls, stopTelemetry, exit } = vi.hoisted(() => {
  const calls: string[] = [];
  return {
    calls,
    stopTelemetry: vi.fn(async () => {
      calls.push('stopTelemetry');
    }),
    exit: vi.fn((code: number) => {
      calls.push(`exit(${code})`);
    }),
  };
});

vi.mock('@core/telemetry', () => ({ stopTelemetry }));
vi.mock('node:process', async (importOriginal) => ({ ...(await importOriginal<typeof import('node:process')>()), exit }));

type Handler = (arg?: unknown) => void;

describe('gracefulShutdown()', () => {
  let handlers: Record<string, Handler>;

  const register = async (...closes: (() => Promise<unknown>)[]) => {
    vi.resetModules();
    const { gracefulShutdown } = await import('./graceful-shutdown');
    gracefulShutdown(...closes);
  };

  beforeEach(() => {
    calls.length = 0;
    handlers = {};
    stopTelemetry.mockClear();
    exit.mockClear();
    vi.spyOn(process, 'once').mockImplementation(function (this: typeof process, event: string | symbol, listener: Handler) {
      handlers[String(event)] = listener;
      return this;
    } as typeof process.once);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should log the crash, run every close step, then flush telemetry and exit with 1', async () => {
    await register(
      async () => calls.push('closeServer'),
      async () => calls.push('closeMongo'),
    );

    handlers['uncaughtException'](new Error('boom'));

    await vi.waitFor(() => expect(exit).toHaveBeenCalled());
    expect(calls).toEqual(['closeServer', 'closeMongo', 'stopTelemetry', 'exit(1)']);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('boom'));
  });

  it('should still flush telemetry when a close step fails', async () => {
    await register(async () => {
      throw new Error('redis down');
    });

    handlers['unhandledRejection'](new Error('rejected'));

    await vi.waitFor(() => expect(exit).toHaveBeenCalled());
    expect(calls).toEqual(['stopTelemetry', 'exit(1)']);
  });

  it('should exit with 0 after a SIGTERM', async () => {
    await register(async () => calls.push('closeServer'));

    handlers['SIGTERM']();

    await vi.waitFor(() => expect(exit).toHaveBeenCalled());
    expect(calls).toEqual(['closeServer', 'stopTelemetry', 'exit(0)']);
  });

  it('should flush and exit only once when the hard timeout fires before close() finishes', async () => {
    vi.useFakeTimers();
    let finishClose: () => void = () => {};
    await register(() => new Promise<void>((resolve) => (finishClose = resolve)));

    handlers['SIGTERM']();
    await vi.advanceTimersByTimeAsync(10_000);
    finishClose();
    await vi.advanceTimersByTimeAsync(0);

    expect(stopTelemetry).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
