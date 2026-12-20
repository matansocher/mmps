import type { WAMessage } from 'baileys';
import { describe, expect, it, vi } from 'vitest';
import { toVoiceNote } from './linked-voice';

const digest = { chatId: 'a', chatName: 'A', messageId: 'b', sender: 'A', fromOwner: false, text: '', sentAt: new Date() };
const voice = (message: WAMessage['message']) => toVoiceNote({ key: { id: 'b' }, message }, digest, { updateMediaMessage: vi.fn() });

describe('toVoiceNote()', () => {
  it('should recognize voice notes, keeping the disappearing timer', () => {
    expect(voice({ audioMessage: { ptt: true, seconds: 7 } })).toMatchObject({ seconds: 7, message: digest, original: { key: { id: 'b' } } });
    expect(voice({ ephemeralMessage: { message: { audioMessage: { ptt: true, contextInfo: { expiration: 86400 } } } } })).toMatchObject({ ephemeralExpiration: 86400 });
  });

  it.each([{ conversation: 'hi' }, { audioMessage: { ptt: false } }, { audioMessage: { ptt: true, viewOnce: true } }, { viewOnceMessageV2Extension: { message: { audioMessage: { ptt: true } } } }])(
    'should ignore %o',
    (message) => {
      expect(voice(message)).toBeUndefined();
    },
  );
});
