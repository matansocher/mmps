import { describe, expect, it, vi } from 'vitest';
import { markBatchDone, storeWhatsAppMessage } from './digest.repository';

const db = vi.hoisted(() => ({ updateOne: vi.fn(), updateMany: vi.fn() }));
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
    await markBatchDone([key._id]);
    expect(db.updateMany).toHaveBeenCalledWith(
      { _id: { $in: [key._id] } },
      {
        $set: { done: true },
        $unset: { text: '', sender: '', chatName: '', chatId: '', contactId: '', messageId: '', fromOwner: '', sentAt: '' },
      },
    );
  });
});
