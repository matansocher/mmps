import type { Context } from 'grammy';
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEvent } from '@services/google-calendar';
import { createReminder } from '@shared/reminders';
import { savePersonFact, saveWhatsAppFollowUp } from '@shared/whatsapp-outbox';
import { digestScreen, handleDigestCallback, handleDigestTimeReply } from './digest-view';
import type { DigestView } from './digest.repository';

const db = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn() }));
vi.mock('@shared/whatsapp-outbox', async () => ({
  ...(await vi.importActual<typeof import('@shared/whatsapp-outbox/utils')>('@shared/whatsapp-outbox/utils')),
  createWhatsAppDraft: vi.fn(async (data) => ({ ...data, _id: new ObjectId() })),
  getWhatsAppContact: vi.fn(async () => null),
  savePersonFact: vi.fn(),
  saveWhatsAppFollowUp: vi.fn(),
}));
vi.mock('./digest.repository', () => ({ digestViews: () => db }));
vi.mock('@core/config', async (original) => ({ ...(await original()), MY_USER_ID: 123 }));
vi.mock('@services/google-calendar', () => ({ createEvent: vi.fn() }));
vi.mock('@shared/reminders', () => ({ createReminder: vi.fn() }));

const id = 'a'.repeat(24);
const view: DigestView = {
  _id: id,
  day: '2099-12-06',
  expiresAt: new Date('2099-12-13'),
  actions: [
    { title: 'Meeting with Daniel', source: 'Daniel', type: 'calendar', localStart: '2099-12-07T09:00', localEnd: null },
    { title: 'Coordinate with Tal', source: 'Tal', type: 'reminder', localStart: null, localEnd: null },
  ],
  recaps: ['Docker video shared'],
};
const makeCtx = (overrides = {}) => ({
  from: { id: 123 },
  chat: { id: 123, type: 'private' },
  me: { id: 987 },
  answerCallbackQuery: vi.fn().mockResolvedValue(true),
  reply: vi.fn(),
  editMessageText: vi.fn(),
  ...overrides,
});
const callback = (ctx: ReturnType<typeof makeCtx>, data: string) => handleDigestCallback(Object.assign(ctx, { callbackQuery: { data } }) as unknown as Context);

describe('WhatsApp digest interaction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.findOne.mockResolvedValue(view);
    db.updateOne.mockResolvedValue({ modifiedCount: 1 });
  });
  it('opens on actions, with all recaps accessible in the same message', async () => {
    const home = digestScreen(view);
    expect(home.text).toContain('Meeting with Daniel');
    expect(home.text).not.toContain('Docker');
    const ctx = makeCtx();
    await callback(ctx, `wd:${id}:r:0`);
    expect(ctx.editMessageText.mock.calls[0][0]).toContain('Docker');
    expect(digestScreen({ ...view, actions: [] }).text).toContain('אין פעולות');
    expect(ctx.reply).not.toHaveBeenCalled();
  });
  it('requires a valid time and explicit confirmation for an unscheduled reminder', async () => {
    const ctx = makeCtx();
    await callback(ctx, `wd:${id}:p:1`);
    const replyTo = (text: string, prompt: string) => handleDigestTimeReply(Object.assign(ctx, { message: { text, reply_to_message: { from: ctx.me, text: prompt } } }) as unknown as Context);
    await replyTo('yesterday', ctx.reply.mock.lastCall?.[0]);
    await replyTo('2099-12-07 17:00', ctx.reply.mock.lastCall?.[0]);
    const [preview, options] = ctx.reply.mock.lastCall ?? [];
    expect(preview).toContain('2099-12-07 17:00');
    expect(createReminder).not.toHaveBeenCalled();
    const confirm = options.reply_markup.inline_keyboard[0][0].callback_data;
    await callback(ctx, confirm);
    db.updateOne.mockResolvedValueOnce({ modifiedCount: 0 });
    await callback(ctx, confirm);
    expect(createReminder).toHaveBeenCalledTimes(1);
    expect(createReminder).toHaveBeenCalledWith({ chatId: 123, message: 'Coordinate with Tal', dueDate: new Date('2099-12-07T15:00:00Z') });
  });
  it('accepts a timed commitment directly, but not from a forwarded group message', async () => {
    await callback(makeCtx({ chat: { id: -555, type: 'group' } }), `wd:${id}:c:0`);
    expect(db.findOne).not.toHaveBeenCalled();
    await callback(makeCtx(), `wd:${id}:c:0`);
    expect(createEvent).toHaveBeenCalledTimes(1);
  });
  it('offers suggested messages, and only drafts one for approval when tapped', async () => {
    const messages = [{ contactId: '5@s.whatsapp.net', name: 'Dana', about: 'הבטחת לשלוח קובץ', text: 'הנה הקובץ' }];
    db.findOne.mockResolvedValue({ ...view, messages });
    const screen = digestScreen({ ...view, messages });
    expect(screen.text).toContain('Dana · הבטחת לשלוח קובץ');
    expect(screen.text).not.toContain('הנה הקובץ');
    const ctx = makeCtx();
    await callback(ctx, `wd:${id}:m:0`);
    expect(ctx.reply.mock.calls[0][0]).toContain('Dana (+5)\n\nהנה הקובץ');
    expect(JSON.stringify(ctx.reply.mock.calls[0][1])).toContain('wm:send:');
    await callback(ctx, `wd:${id}:m:7`);
    expect(ctx.reply).toHaveBeenCalledOnce();
  });

  it('saves a follow-up only when tapped, then shows it as done', async () => {
    const followUps = [{ contactId: '5@s.whatsapp.net', name: 'Yossi', event: 'ראיון עבודה', date: '2099-12-08' }];
    db.findOne.mockResolvedValue({ ...view, followUps });
    expect(digestScreen({ ...view, followUps }).text).toContain('🤞 Yossi · ראיון עבודה · 2099-12-08');
    expect(saveWhatsAppFollowUp).not.toHaveBeenCalled();
    const ctx = makeCtx();
    await callback(ctx, `wd:${id}:f:0`);
    expect(saveWhatsAppFollowUp).toHaveBeenCalledExactlyOnceWith({ recipient: expect.objectContaining({ chatId: '5@s.whatsapp.net', name: 'Yossi' }), event: 'ראיון עבודה', date: '2099-12-08' });
    expect(ctx.editMessageText.mock.calls[0][0]).toContain('✅ Yossi');
    db.findOne.mockResolvedValue({ ...view, followUps, claimed: { f0: true } });
    await callback(ctx, `wd:${id}:f:0`);
    expect(saveWhatsAppFollowUp).toHaveBeenCalledOnce();
  });

  it('remembers a fact about a person only when tapped', async () => {
    const facts = [{ contactId: '5@s.whatsapp.net', name: 'Dana', fact: 'אלרגיה לאגוזים' }];
    db.findOne.mockResolvedValue({ ...view, facts });
    expect(digestScreen({ ...view, facts }).text).toContain('🧠 Dana · אלרגיה לאגוזים');
    const ctx = makeCtx();
    await callback(ctx, `wd:${id}:k:0`);
    expect(savePersonFact).toHaveBeenCalledExactlyOnceWith({ chatId: '5@s.whatsapp.net', name: 'Dana', fact: 'אלרגיה לאגוזים' });
    expect(ctx.editMessageText.mock.calls[0][0]).toContain('✅ Dana');
  });
});
