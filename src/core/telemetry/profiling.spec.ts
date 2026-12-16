import { env } from 'node:process';

const { init, startHeapProfiling } = vi.hoisted(() => ({ init: vi.fn(), startHeapProfiling: vi.fn() }));

vi.mock('@pyroscope/nodejs', () => ({ default: { init, startHeapProfiling } }));

describe('startProfiling()', () => {
  const keys = ['PYROSCOPE_SERVER_ADDRESS', 'PYROSCOPE_BASIC_AUTH_USER', 'PYROSCOPE_BASIC_AUTH_PASSWORD', 'OTEL_SERVICE_NAME'] as const;
  const original = Object.fromEntries(keys.map((key) => [key, env[key]]));

  const load = async () => {
    vi.resetModules();
    return import('./profiling');
  };

  beforeEach(() => {
    init.mockReset();
    startHeapProfiling.mockReset();
    for (const key of keys) delete env[key];
  });

  afterEach(() => {
    for (const key of keys) {
      if (original[key] === undefined) delete env[key];
      else env[key] = original[key];
    }
  });

  it('should do nothing when no server address is configured', async () => {
    const { startProfiling } = await load();

    await startProfiling();

    expect(init).not.toHaveBeenCalled();
    expect(startHeapProfiling).not.toHaveBeenCalled();
  });

  it('should start heap profiling only, once, with the configured credentials', async () => {
    env.PYROSCOPE_SERVER_ADDRESS = 'https://profiles.example.com';
    env.PYROSCOPE_BASIC_AUTH_USER = '123';
    env.PYROSCOPE_BASIC_AUTH_PASSWORD = 'token';
    const { startProfiling } = await load();

    await startProfiling();
    await startProfiling();

    expect(init).toHaveBeenCalledTimes(1);
    expect(init).toHaveBeenCalledWith({ serverAddress: 'https://profiles.example.com', appName: 'mmps', basicAuthUser: '123', basicAuthPassword: 'token' });
    expect(startHeapProfiling).toHaveBeenCalledTimes(1);
  });

  it('should not throw when the profiler fails to start', async () => {
    env.PYROSCOPE_SERVER_ADDRESS = 'https://profiles.example.com';
    init.mockImplementation(() => {
      throw new Error('native module missing');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { startProfiling } = await load();

    await expect(startProfiling()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('Heap profiling disabled: native module missing');
    warn.mockRestore();
  });
});
