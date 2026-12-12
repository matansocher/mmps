import type { WAMessage } from 'baileys';
import { describe, expect, it } from 'vitest';
import { normalizeLinkedMessage } from './linked-message';

const base: WAMessage = { key: { id: 'id', remoteJid: '123@g.us', participant: '45@s.whatsapp.net' }, messageTimestamp: 1748000000, pushName: 'Guest', message: { conversation: 'Friday?' } };

describe('normalizeLinkedMessage', () => {
  it('keeps the group and actual speaker separate', () => {
    expect(normalizeLinkedMessage(base, new Map([['123@g.us', 'Family']]))).toMatchObject({ chatName: 'Family', sender: 'Guest', fromOwner: false, text: 'Friday?', sentAt: new Date(1748000000000) });
  });
  it('keeps outgoing-only chats and labels media without downloading it', () => {
    const message = { ...base, key: { id: 'id', remoteJid: '23@s.whatsapp.net', remoteJidAlt: '456@lid', fromMe: true }, message: { imageMessage: { caption: 'Tuesday at 5' } } };
    expect(normalizeLinkedMessage(message, new Map([['456@lid', 'Alex']]))).toMatchObject({
      chatId: '456@lid',
      chatName: 'Alex',
      fromOwner: true,
      sender: 'Me',
      text: '[image not processed] Tuesday at 5',
    });
  });
  it('does not extract view-once captions', () => {
    const message = { ...base, message: { viewOnceMessageV2: { message: { imageMessage: { caption: 'private' } } } } };
    expect(normalizeLinkedMessage(message, new Map())?.text).toBe('[View-once media not processed]');
  });
  it.each(['status@broadcast', 'feed@newsletter'])('excludes non-chat destinations: %s', (remoteJid) => {
    expect(normalizeLinkedMessage({ ...base, key: { ...base.key, remoteJid } }, new Map())).toBeUndefined();
  });
  it('identifies the person in direct chats by phone number, and never in groups', () => {
    const message = { ...base, key: { id: 'id', remoteJid: '456@lid', remoteJidAlt: '23@s.whatsapp.net' } };
    expect(normalizeLinkedMessage(message, new Map())).toMatchObject({ chatId: '456@lid', contactId: '23@s.whatsapp.net' });
    expect(normalizeLinkedMessage(base, new Map())).not.toHaveProperty('contactId');
  });
});
