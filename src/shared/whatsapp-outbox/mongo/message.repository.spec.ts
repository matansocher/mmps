import { describe, expect, it, vi } from 'vitest';
import { searchWhatsAppMessages } from './message.repository';

const db = vi.hoisted(() => ({ find: vi.fn() }));
vi.mock('@core/mongo', () => ({ getMongoCollection: () => db }));

describe('searchWhatsAppMessages()', () => {
  it('should skip erased messages and match the query as plain text', async () => {
    db.find.mockReturnValue({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) });
    await searchWhatsAppMessages({ query: '50% (a+b)', contactId: 'x', limit: 5 });
    const [{ done, text, $or }] = db.find.mock.calls[0];
    expect(done).toBe(false);
    expect(new RegExp(text.$regex, text.$options).test('got 50% (A+B) off')).toBe(true);
    expect($or).toEqual([{ contactId: 'x' }, { chatId: 'x' }]);
    await searchWhatsAppMessages({ contactId: 'x', limit: 5 });
    expect(db.find.mock.calls[1][0]).not.toHaveProperty('text');
  });
});
