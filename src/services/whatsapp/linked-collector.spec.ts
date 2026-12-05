import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { startLinkedCollector } from './linked-collector';

const { acquire, connect } = vi.hoisted(() => ({ acquire: vi.fn(), connect: vi.fn() }));
vi.mock('./auth', () => ({ loadReadyWhatsAppAuth: acquire, WHATSAPP_SOCKET_OPTIONS: {} }));
vi.mock('baileys', async (original) => ({ ...(await original<typeof import('baileys')>()), default: connect }));

describe('linked WhatsApp collector', () => {
  it('waits for the pairing command instead of creating an unpaired socket', async () => {
    acquire.mockResolvedValueOnce(null);
    const stop = startLinkedCollector(vi.fn(), vi.fn());
    await stop();
    expect(connect).not.toHaveBeenCalled();
  });

  it('stores offline append messages and invalidates the session on logout', async () => {
    const auth = { state: {}, invalidate: vi.fn().mockResolvedValue(undefined), release: vi.fn().mockResolvedValue(undefined) };
    acquire.mockResolvedValueOnce(auth);
    const ev = new EventEmitter();
    connect.mockReturnValueOnce({ ev });
    const store = vi.fn();
    const notify = vi.fn();
    const stop = startLinkedCollector(store, notify);
    try {
      await vi.waitFor(() => expect(ev.listenerCount('messages.upsert')).toBe(1));
      ev.emit('messages.upsert', { type: 'append', messages: [{ key: { id: '42', remoteJid: '12@lid', fromMe: true }, message: { conversation: 'Tomorrow?' }, messageTimestamp: 1780000000 }] });
      ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
      await vi.waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
      expect(store).toHaveBeenCalledWith(expect.objectContaining({ messageId: '42', fromOwner: true, text: 'Tomorrow?' }));
      expect(auth.invalidate).toHaveBeenCalledOnce();
      expect(auth.release).toHaveBeenCalledOnce();
    } finally {
      await stop();
    }
  });
});
