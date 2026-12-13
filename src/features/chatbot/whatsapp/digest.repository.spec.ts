import { describe, expect, it, vi } from 'vitest';
import { recordWhatsAppActivity } from '@shared/whatsapp-outbox';
import { claimVoiceNote, eraseDigestedBefore, markBatchDigested, storeWhatsAppMessage } from './digest.repository';

const db = vi.hoisted(() => ({ updateOne: vi.fn(), updateMany: vi.fn() }));
vi.mock('@shared/whatsapp-outbox', () => ({ MESSAGES_COLLECTION: 'messages', recordWhatsAppActivity: vi.fn() }));
vi.mock('@core/mongo', () => ({ getMongoCollection: () => db }));

describe('WhatsApp transcript persistence', () => {
  it('deduplicates redeliveries without restoring raw text and expires by Jerusalem calendar day across DST', async () => {
    const message = { chatId: 'family', chatName: 'Family', messageId: 'a', sender: 'Bob', fromOwner: false, text: '[audio not processed]', sentAt: new Date('2026-03-25T22:01:00Z') };
    await storeWhatsAppMessage(message);
    await storeWhatsAppMessage({ ...message, chatName: 'New name' });
    const [[key, insert, options], [replayKey, replay]] = db.updateOne.mock.calls;
    expect(key).toEqual(replayKey);
    expect(insert.$setOnInsert).toMatchObject({ day: '2026-03-26', expiresAt: new Date('2026-04-02T21:00Z'), done: false, text: message.text });
    expect(Object.keys(replay)).toEqual(['$setOnInsert']);
    expect(options.upsert).toBe(true);
    await markBatchDigested([key._id]);
    expect(db.updateMany).toHaveBeenLastCalledWith({ _id: { $in: [key._id] } }, { $set: { digested: true } });
    await eraseDigestedBefore('2026-03-27');
    expect(db.updateMany).toHaveBeenLastCalledWith(
      { day: { $lt: '2026-03-27' }, digested: true, done: false },
      {
        $set: { done: true },
        $unset: { text: '', sender: '', chatName: '', chatId: '', contactId: '', messageId: '', fromOwner: '', sentAt: '' },
      },
    );
  });

  it('ignores the transcriptions it posted itself, and claims a voice note only once', async () => {
    db.updateOne.mockReset();
    const message = { chatId: 'a', chatName: 'A', messageId: 'b', sender: 'Me', fromOwner: true, text: 'Message transcription:\nhi', sentAt: new Date() };
    vi.mocked(recordWhatsAppActivity).mockClear();
    await storeWhatsAppMessage(message);
    expect(db.updateOne).not.toHaveBeenCalled();
    expect(recordWhatsAppActivity).not.toHaveBeenCalled();
    db.updateOne.mockResolvedValueOnce({ modifiedCount: 1 }).mockResolvedValueOnce({ modifiedCount: 0 });
    expect([await claimVoiceNote(message), await claimVoiceNote(message)]).toEqual([true, false]);
  });

  it('records when the chat was last active under the id of the person', async () => {
    const sentAt = new Date('2026-03-26T10:00:00Z');
    await storeWhatsAppMessage({ chatId: '9@lid', contactId: '5@s.whatsapp.net', chatName: 'A', messageId: 'c', sender: 'Me', fromOwner: true, text: 'hi', sentAt });
    expect(recordWhatsAppActivity).toHaveBeenLastCalledWith('5@s.whatsapp.net', sentAt, true);
  });
});
