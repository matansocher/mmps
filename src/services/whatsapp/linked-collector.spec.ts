import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { startLinkedCollector } from './linked-collector';
import { sendLinkedMessage, WhatsAppNotSentError } from './linked-sender';

const { acquire, connect } = vi.hoisted(() => ({ acquire: vi.fn(), connect: vi.fn() }));
vi.mock('./auth', () => ({ loadReadyWhatsAppAuth: acquire, WHATSAPP_SOCKET_OPTIONS: {} }));
vi.mock('baileys', async (original) => ({ ...(await original<typeof import('baileys')>()), default: connect }));

describe('linked WhatsApp collector', () => {
  it('waits for the pairing command instead of creating an unpaired socket', async () => {
    acquire.mockResolvedValueOnce(null);
    const stop = startLinkedCollector(vi.fn(), vi.fn(), vi.fn(), vi.fn());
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
    const stop = startLinkedCollector(store, vi.fn(), vi.fn(), notify);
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

  it('loads the address book on connect and only allows sending while connected', async () => {
    const setKeys = vi.fn().mockResolvedValue(undefined);
    acquire.mockResolvedValueOnce({ state: { keys: { set: setKeys } }, invalidate: vi.fn(), release: vi.fn().mockResolvedValue(undefined) });
    const ev = new EventEmitter();
    const resyncAppState = vi.fn(async () => {
      ev.emit('contacts.upsert', [{ id: '972501234567@s.whatsapp.net', name: 'Dana' }]);
    });
    const sendMessage = vi.fn().mockResolvedValue({ key: { id: 'sent-1' }, message: { conversation: 'hi' } });
    connect.mockReturnValueOnce({ ev, resyncAppState, sendMessage, groupFetchAllParticipating: vi.fn().mockResolvedValue({ '1@g.us': { id: '1@g.us', subject: 'Family' } }) });
    const storeContacts = vi.fn().mockResolvedValue(undefined);
    const notify = vi.fn().mockResolvedValue(undefined);
    const stop = startLinkedCollector(vi.fn(), storeContacts, vi.fn(), notify);
    try {
      await vi.waitFor(() => expect(ev.listenerCount('connection.update')).toBe(1));
      ev.emit('connection.update', { connection: 'open' });
      await vi.waitFor(() => expect(storeContacts).toHaveBeenCalledTimes(2));
      expect(storeContacts).toHaveBeenCalledWith([{ id: '972501234567@s.whatsapp.net', savedName: 'Dana' }]);
      expect(storeContacts).toHaveBeenCalledWith([{ id: '1@g.us', savedName: 'Family' }]);

      await sendLinkedMessage('1@g.us', 'hi');
      expect(sendMessage).toHaveBeenCalledOnce();
      ev.emit('messages.update', [{ key: { id: 'sent-1' }, update: { status: 0 } }]);
      expect(notify).toHaveBeenCalledOnce();

      ev.emit('connection.update', { connection: 'close' });
      await expect(sendLinkedMessage('1@g.us', 'hi')).rejects.toBeInstanceOf(WhatsAppNotSentError);
    } finally {
      await stop();
    }
  });
});
