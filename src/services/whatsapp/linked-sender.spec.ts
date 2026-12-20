import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSentMessage, listLinkedGroups, sendLinkedMessage, setActiveSocket, WhatsAppNotSentError } from './linked-sender';

const CHAT = '972501234567@s.whatsapp.net';

function connect(overrides = {}) {
  const socket = {
    onWhatsApp: vi.fn().mockResolvedValue([{ jid: CHAT, exists: true }]),
    sendMessage: vi.fn().mockResolvedValue({ key: { id: 'm1' }, message: { conversation: 'hi' } }),
    groupFetchAllParticipating: vi.fn().mockResolvedValue({}),
    ...overrides,
  };
  setActiveSocket(socket);
  return socket;
}

describe('sendLinkedMessage()', () => {
  afterEach(() => setActiveSocket(null));

  it('should report a safe failure when disconnected', async () => {
    await expect(sendLinkedMessage(CHAT, 'hi')).rejects.toBeInstanceOf(WhatsAppNotSentError);
  });

  it('should send and remember the message for decryption retries', async () => {
    const socket = connect();
    await sendLinkedMessage(CHAT, 'hi');
    expect(socket.sendMessage).toHaveBeenCalledExactlyOnceWith(CHAT, { text: 'hi' }, {});
    expect(getSentMessage('m1')).toEqual({ conversation: 'hi' });
  });

  it('should reply to a message, placing it in the chat the reply is sent to', async () => {
    const socket = connect();
    const message = { audioMessage: { ptt: true } };
    await sendLinkedMessage(CHAT, 'hi', { ephemeralExpiration: 60, replyTo: { key: { id: 'v1', remoteJid: '9@lid', fromMe: false }, message } });
    expect(socket.sendMessage).toHaveBeenCalledExactlyOnceWith(CHAT, { text: 'hi' }, { ephemeralExpiration: 60, quoted: { key: { id: 'v1', remoteJid: CHAT, fromMe: false }, message } });
  });

  it.each([{ onWhatsApp: vi.fn().mockResolvedValue([]) }, { onWhatsApp: vi.fn().mockRejectedValue(new Error('timeout')) }])('should not send when the number cannot be verified', async (overrides) => {
    const socket = connect(overrides);
    await expect(sendLinkedMessage(CHAT, 'hi')).rejects.toBeInstanceOf(WhatsAppNotSentError);
    expect(socket.sendMessage).not.toHaveBeenCalled();
  });

  it('should skip the number check for groups', async () => {
    const socket = connect();
    await sendLinkedMessage('1@g.us', 'hi');
    expect(socket.onWhatsApp).not.toHaveBeenCalled();
  });

  it('should not claim a safe failure once sending has started', async () => {
    connect({ sendMessage: vi.fn().mockRejectedValue(new Error('closed')) });
    await expect(sendLinkedMessage(CHAT, 'hi')).rejects.not.toBeInstanceOf(WhatsAppNotSentError);
  });
});

describe('listLinkedGroups()', () => {
  afterEach(() => setActiveSocket(null));

  it('should identify members by phone number and skip groups the owner cannot write in', async () => {
    const group = { owner: undefined, participants: [{ id: '99@lid', phoneNumber: CHAT }, { id: '5@lid' }] };
    connect({ groupFetchAllParticipating: vi.fn().mockResolvedValue({ a: { ...group, id: 'a@g.us', subject: 'Friends' }, b: { ...group, id: 'b@g.us', subject: 'News', announce: true } }) });
    expect(await listLinkedGroups()).toEqual([{ chatId: 'a@g.us', name: 'Friends', memberIds: [CHAT, '5@lid'] }]);
  });
});
