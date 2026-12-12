import { DisconnectReason, makeWASocket } from 'baileys';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { stdin, stdout } from 'node:process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acquireWhatsAppPairingAuth, loadReadyWhatsAppAuth } from './auth';
import { pairWhatsApp } from './pair';

const records = vi.hoisted(() => ({ updateOne: vi.fn(), findOneAndUpdate: vi.fn(), bulkWrite: vi.fn(), find: vi.fn(), deleteMany: vi.fn() }));
vi.mock('@core/mongo', () => ({
  createMongoConnection: vi.fn(),
  getMongoCollection: () => records,
  getMongoClient: () => ({ withSession: (run: (session: unknown) => unknown) => run({ withTransaction: (write: () => unknown) => write() }) }),
}));
vi.mock('baileys', async (load) => ({ ...(await load<typeof import('baileys')>()), makeWASocket: vi.fn() }));

const lost = vi.fn();
const validKey = randomBytes(32).toString('base64');

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('WHATSAPP_SESSION_ENCRYPTION_KEY', validKey);
  records.updateOne.mockResolvedValue({ matchedCount: 1 });
  records.findOneAndUpdate.mockResolvedValue({ _id: 'session' });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('encrypted WhatsApp auth', () => {
  it.each(['', validKey.slice(1), `${validKey}!`, `${validKey}\n`, randomBytes(31).toString('base64'), randomBytes(33).toString('base64')])(
    'rejects invalid key %# before accessing Mongo',
    async (value) => {
      vi.stubEnv('WHATSAPP_SESSION_ENCRYPTION_KEY', value);
      await expect(loadReadyWhatsAppAuth(lost)).rejects.toThrow('32 bytes');
      expect(records.findOneAndUpdate).not.toHaveBeenCalled();
    },
  );

  it('only claims a ready, available session when polling and never upserts one', async () => {
    records.findOneAndUpdate.mockResolvedValue(null);
    await expect(loadReadyWhatsAppAuth(lost)).resolves.toBeNull();
    expect(records.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ ready: true, $expr: expect.any(Object) }), expect.anything(), { returnDocument: 'after' });
    expect(records.updateOne).not.toHaveBeenCalled();
    await expect(acquireWhatsAppPairingAuth(lost)).rejects.toThrow('in use');
  });

  it('encrypts credentials with a fresh nonce, restores buffers, and refuses tampered records', async () => {
    const auth = await acquireWhatsAppPairingAuth(lost);
    const secret = auth.state.creds.advSecretKey;
    await auth.saveCreds();
    const first = records.updateOne.mock.lastCall?.[1].$set.data;
    await auth.saveCreds();
    const second: string = records.updateOne.mock.lastCall?.[1].$set.data;
    expect(first).not.toEqual(second);
    expect(Buffer.from(second, 'base64').toString()).not.toContain(secret);
    await auth.release();
    records.findOneAndUpdate.mockResolvedValue({ _id: 'session', data: second });
    const restored = await loadReadyWhatsAppAuth(lost);
    if (!restored) throw new Error('Expected a restored session');
    expect(restored.state.creds.advSecretKey).toEqual(secret);
    expect(Buffer.from(restored.state.creds.noiseKey.private)).toEqual(Buffer.from(auth.state.creds.noiseKey.private));
    await restored.invalidate();
    expect(records.updateOne.mock.lastCall?.[1]).toMatchObject({ $unset: { data: '' }, $set: { ready: false } });
    const damaged = Buffer.from(second, 'base64');
    damaged[13] ^= 1;
    records.findOneAndUpdate.mockResolvedValue({ _id: 'session', data: damaged.toString('base64') });
    await expect(loadReadyWhatsAppAuth(lost)).rejects.toThrow();
  });

  it('uses opaque signal key IDs, restores protobufs and removes deleted keys', async () => {
    const auth = await acquireWhatsAppPairingAuth(lost);
    try {
      const keyData = randomBytes(16);
      await auth.state.keys.set({ 'app-state-sync-key': { privateId: { keyData } } });
      const [[{ updateOne }]] = records.bulkWrite.mock.lastCall ?? [];
      const { filter, update } = updateOne;
      expect(filter._id).not.toContain('privateId');
      records.find.mockReturnValue({ toArray: async () => [{ ...filter, ...update.$set }] });
      const values = await auth.state.keys.get('app-state-sync-key', ['privateId']);
      expect(values.privateId.keyData).toEqual(keyData);
      expect(values.privateId.constructor.name).toEqual('AppStateSyncKeyData');
      await auth.state.keys.set({ 'app-state-sync-key': { privateId: null } });
      expect(records.bulkWrite.mock.lastCall?.[0]).toEqual([{ deleteOne: { filter } }]);
    } finally {
      await auth.release();
    }
  });

  it('fences a lost owner and never publishes after a failed write', async () => {
    const auth = await acquireWhatsAppPairingAuth(lost);
    records.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(auth.saveCreds()).rejects.toThrow('lease lost');
    expect(lost).toHaveBeenCalledOnce();
    await expect(auth.publish()).rejects.toThrow();
    expect(records.updateOne.mock.calls.some(([, update]) => update.$set?.ready)).toEqual(false);
    await auth.release();
  });

  it('stops a live socket before expiry even if renewal hangs', async () => {
    vi.useFakeTimers();
    const auth = await acquireWhatsAppPairingAuth(lost);
    records.updateOne.mockImplementationOnce(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lost).toHaveBeenCalledOnce();
    await expect(auth.saveCreds()).rejects.toThrow();
    await auth.release();
  });
});

describe('terminal pairing', () => {
  function terminal(interactive: boolean) {
    for (const stream of [stdin, stdout]) {
      const original = Object.getOwnPropertyDescriptor(stream, 'isTTY');
      Object.defineProperty(stream, 'isTTY', { configurable: true, value: interactive });
      afterEachCleanup.push(() => {
        if (original) Object.defineProperty(stream, 'isTTY', original);
        else Reflect.deleteProperty(stream, 'isTTY');
      });
    }
    vi.spyOn(stdout, 'write').mockReturnValue(true);
  }
  const afterEachCleanup: (() => void)[] = [];
  afterEach(() => {
    for (const restore of afterEachCleanup.splice(0)) restore();
  });

  it('never opens a socket or claims auth without a TTY', async () => {
    terminal(false);
    await expect(pairWhatsApp()).rejects.toThrow('interactive terminal');
    expect(makeWASocket).not.toHaveBeenCalled();
    expect(records.updateOne).not.toHaveBeenCalled();
  });

  it('prints one ASCII phone pairing code instead of a QR even if WhatsApp refreshes it', async () => {
    terminal(true);
    const ev = new EventEmitter();
    const requestPairingCode = vi.fn().mockResolvedValue('ABCD1234');
    const end = vi.fn(async () => {
      ev.emit('connection.update', { connection: 'close' });
    });
    vi.mocked(makeWASocket).mockReturnValueOnce({ ev, end, requestPairingCode } as unknown as ReturnType<typeof makeWASocket>);
    const pairing = pairWhatsApp(async () => '12025550123');
    await vi.waitFor(() => expect(makeWASocket).toHaveBeenCalledOnce());
    ev.emit('connection.update', { qr: 'mock-qr' });
    ev.emit('connection.update', { qr: 'refreshed-qr' });
    await vi.waitFor(() => expect(stdout.write).toHaveBeenCalledWith('Link with phone number instead: ABCD-1234\n'));
    expect(requestPairingCode.mock.calls).toEqual([['12025550123']]);
    vi.mocked(makeWASocket).mock.calls[0][0].auth.creds.me = { id: 'test-device' };
    ev.emit('connection.update', { connection: 'open' });
    await pairing;
  });

  it('restarts once and waits for socket closure and the last credential write before publishing', async () => {
    terminal(true);
    const first = new EventEmitter();
    const second = new EventEmitter();
    const end = vi.fn().mockResolvedValue(undefined);
    vi.mocked(makeWASocket).mockReturnValueOnce({ ev: first, end } as unknown as ReturnType<typeof makeWASocket>);
    vi.mocked(makeWASocket).mockReturnValueOnce({ ev: second, end } as unknown as ReturnType<typeof makeWASocket>);
    const pairing = pairWhatsApp();
    await vi.waitFor(() => expect(makeWASocket).toHaveBeenCalledTimes(1));
    const creds = vi.mocked(makeWASocket).mock.calls[0][0].auth.creds;
    creds.me = { id: 'test-device' };
    first.emit('creds.update', { me: creds.me });
    first.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: DisconnectReason.restartRequired } } } });
    await vi.waitFor(() => expect(makeWASocket).toHaveBeenCalledTimes(2));
    second.emit('connection.update', { connection: 'open' });
    const ready = () => records.updateOne.mock.calls.some(([, update]) => update.$set?.ready);
    expect(ready()).toEqual(false);
    const pending: { finishWrite?: () => void } = {};
    records.updateOne.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          pending.finishWrite = () => resolve({ matchedCount: 1 });
        }),
    );
    second.emit('creds.update', {});
    second.emit('connection.update', { connection: 'close' });
    await vi.waitFor(() => expect(pending.finishWrite).toBeTypeOf('function'));
    expect(ready()).toEqual(false);
    pending.finishWrite?.();
    await pairing;
    expect(ready()).toEqual(true);
  });
});
