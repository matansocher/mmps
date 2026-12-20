import type { Context } from 'grammy';
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MY_USER_ID } from '@core/config';
import { createEvent } from '@services/google-calendar';
import { createReminder } from '@shared/reminders';
import { savePersonFact, saveWhatsAppFollowUp } from '@shared/whatsapp-outbox';
import { digestScreen, handleDigestCallback, handleDigestTimeReply } from './digest-view';
import type { DigestView } from './digest.repository';
import { runIdeaLookup } from './idea-lookup';
import { saveDislikedIdea } from './idea.repository';

const db = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn() }));

vi.mock('@shared/whatsapp-outbox', async () => ({
  ...(await vi.importActual<typeof import('@shared/whatsapp-outbox/utils')>('@shared/whatsapp-outbox/utils')),
  createWhatsAppNudge: vi.fn(async (data) => ({ ...data, _id: new ObjectId() })),
  getWhatsAppContact: vi.fn(async () => null),
  savePersonFact: vi.fn(),
  saveWhatsAppFollowUp: vi.fn(),
}));
vi.mock('./idea-lookup', () => ({ runIdeaLookup: vi.fn() }));
vi.mock('./idea.repository', () => ({ saveDislikedIdea: vi.fn() }));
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
const recorder = { recordProactiveMessage: vi.fn() };
const makeCtx = (overrides = {}) => ({
  from: { id: 123 },
  chat: { id: 123, type: 'private' },
  me: { id: 987 },
  answerCallbackQuery: vi.fn().mockResolvedValue(true),
  reply: vi.fn(),
  editMessageText: vi.fn(),
  ...overrides,
});
const callback = (ctx: ReturnType<typeof makeCtx>, data: string) => handleDigestCallback(Object.assign(ctx, { callbackQuery: { data } }) as unknown as Context, recorder);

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
  it('suggests whom to write to, and offers reminder times when tapped', async () => {
    const messages = [{ contactId: '5@s.whatsapp.net', name: 'Dana', about: 'הבטחת לשלוח קובץ' }];
    db.findOne.mockResolvedValue({ ...view, messages });
    const screen = digestScreen({ ...view, messages });
    expect(screen.text).toContain('Dana · הבטחת לשלוח קובץ');
    const ctx = makeCtx();
    await callback(ctx, `wd:${id}:m:0`);
    expect(ctx.reply.mock.calls[0][0]).toEqual('💬 Dana · הבטחת לשלוח קובץ');
    expect(JSON.stringify(ctx.reply.mock.calls[0][1])).toContain('wn:tomorrow:');
    expect(createReminder).not.toHaveBeenCalled();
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

  describe('idea', () => {
    const idea = { contactId: '1@g.us', name: 'Friends', reason: 'לא מצאתם מועד', kind: 'lookup' as const, request: 'מה פתוח בחמישי?' };
    beforeEach(() => db.findOne.mockResolvedValue({ ...view, idea }));

    it('shows exactly what will be looked up, and runs it once when tapped', async () => {
      expect(digestScreen({ ...view, idea }).text).toContain('🔎 מה פתוח בחמישי?');
      vi.mocked(runIdeaLookup).mockResolvedValue('התשובה');
      const ctx = makeCtx();
      await callback(ctx, `wd:${id}:i:0`);
      db.updateOne.mockResolvedValueOnce({ modifiedCount: 0 });
      await callback(ctx, `wd:${id}:i:0`);
      expect(runIdeaLookup).toHaveBeenCalledExactlyOnceWith(idea.request);
      expect(ctx.reply).toHaveBeenCalledOnce();
      expect(recorder.recordProactiveMessage).toHaveBeenCalledExactlyOnceWith(MY_USER_ID, `${idea.reason}\nהתשובה`, 'whatsapp-idea', { untrusted: true });
    });

    it('can be retried after a failure', async () => {
      vi.mocked(runIdeaLookup).mockRejectedValue(new Error('down'));
      await callback(makeCtx(), `wd:${id}:i:0`);
      expect(db.updateOne).toHaveBeenLastCalledWith(expect.anything(), { $unset: { 'claimed.i0': '' } });
    });

    it('only offers a reminder for an idea to write to someone', async () => {
      db.findOne.mockResolvedValue({ ...view, idea: { ...idea, kind: 'message', request: 'יום חמישי?' } });
      const ctx = makeCtx();
      await callback(ctx, `wd:${id}:i:0`);
      expect(JSON.stringify(ctx.reply.mock.calls[0])).toContain('wn:tomorrow:');
      expect(runIdeaLookup).not.toHaveBeenCalled();
    });

    it('remembers an idea that was not useful and hides it', async () => {
      const ctx = makeCtx();
      await callback(ctx, `wd:${id}:x:0`);
      expect(saveDislikedIdea).toHaveBeenCalledWith(id, idea.reason);
      expect(ctx.editMessageText.mock.calls[0][0]).not.toContain(idea.reason);
    });
  });

  it('fits in one Telegram message even when every section is full', () => {
    const contact = { contactId: 'x', name: 'n'.repeat(200) };
    const full = {
      ...view,
      actions: Array(4).fill({ title: 't'.repeat(100), source: 's'.repeat(200), type: 'calendar', localStart: '2099-12-07T09:00', localEnd: '2099-12-07T10:00' }),
      messages: Array(4).fill({ ...contact, about: 'a'.repeat(150) }),
      followUps: Array(3).fill({ ...contact, event: 'e'.repeat(100), date: '2099-12-07' }),
      facts: Array(3).fill({ ...contact, fact: 'f'.repeat(100) }),
      idea: { ...contact, reason: 'r'.repeat(250), kind: 'lookup' as const, request: 'q'.repeat(300) },
    };
    expect(digestScreen(full).text.length).toBeLessThan(4096);
  });
});
