import type { EventEmitter } from 'node:events';
import { env } from 'node:process';

const { instances } = vi.hoisted(() => ({ instances: [] as { status: string }[] }));

vi.mock('ioredis', async () => {
  const { EventEmitter: Emitter } = await import('node:events');
  class FakeRedis extends Emitter {
    status = 'connecting';
    constructor() {
      super();
      instances.push(this);
    }
  }
  return { default: FakeRedis };
});

describe('waitForRedisReady()', () => {
  const originalUrl = env.REDIS_URL;

  const load = async () => {
    vi.resetModules();
    instances.length = 0;
    env.REDIS_URL = 'redis://localhost:6379';
    const redis = await import('./redis');
    redis.getRedisConnection();
    return { ...redis, client: instances[0] as EventEmitter & { status: string } };
  };

  afterEach(() => {
    vi.useRealTimers();
    if (originalUrl === undefined) delete env.REDIS_URL;
    else env.REDIS_URL = originalUrl;
  });

  it('should resolve true immediately when already connected', async () => {
    const { waitForRedisReady, client } = await load();
    client.status = 'ready';

    await expect(waitForRedisReady()).resolves.toEqual(true);
  });

  it('should resolve true once the connection becomes ready', async () => {
    const { waitForRedisReady, client } = await load();

    const ready = waitForRedisReady();
    client.status = 'ready';
    client.emit('ready');

    await expect(ready).resolves.toEqual(true);
  });

  it('should resolve false and stop listening when it does not connect in time', async () => {
    vi.useFakeTimers();
    const { waitForRedisReady, client } = await load();

    const ready = waitForRedisReady(1_000);
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(ready).resolves.toEqual(false);
    expect(client.listenerCount('ready')).toEqual(0);
  });
});
