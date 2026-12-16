import { type Bot, GrammyError } from 'grammy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWhatsAppContact } from '@shared/whatsapp-outbox';
import { buildBriefing } from './briefing';
import { sendPendingWhatsAppDigests } from './delivery';
import { type DigestJob, eraseDigestedBefore, getDigestedMessages, getOrStartDigest, markBatchDigested, readBatch } from './digest.repository';

const db = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn() }));
const approvals = vi.hoisted(() => ({ bulkWrite: vi.fn(), updateMany: vi.fn() }));
const views = vi.hoisted(() => ({ findOneAndUpdate: vi.fn() }));
vi.mock('@core/config', async (original) => ({ ...(await original()), MY_USER_ID: 456 }));
vi.mock('@services/google-calendar', () => ({ listEvents: vi.fn(async () => []) }));
vi.mock('@shared/whatsapp-outbox', async (original) => ({
  ...(await original<typeof import('@shared/whatsapp-outbox')>()),
  getPersonFacts: vi.fn(async () => []),
  getWhatsAppContact: vi.fn(),
}));
vi.mock('./briefing', async (original) => ({ ...(await original<typeof import('./briefing')>()), buildBriefing: vi.fn() }));
vi.mock('./idea', () => ({ findIdea: vi.fn() }));
vi.mock('./digest.repository', async (original) => ({
  ...(await original()),
  digestJobs: () => db,
  digestViews: () => views,
  approvalActions: () => approvals,
  getOrStartDigest: vi.fn(),
  readBatch: vi.fn(async () => []),
  markBatchDigested: vi.fn(),
  eraseDigestedBefore: vi.fn(),
  getDigestedMessages: vi.fn(),
}));

describe('WhatsApp digest outbox', () => {
  const day = '2026-12-01';
  const fact = { contactId: 'dana', name: 'Dana', fact: 'x' };
  let job: DigestJob;
  const send = vi.fn();
  const bot = { api: { sendMessage: send } } as unknown as Bot;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T22:00Z'));
    job = {
      _id: day,
      token: 'token',
      state: 'ready',
      sentParts: 0,
      page: 0,
      pages: [
        { text: 'first', actions: [] },
        { text: 'second', actions: [] },
      ],
      ids: ['abc'],
      changedAt: new Date(),
      expiresAt: new Date('2026-12-10'),
    };
    vi.mocked(getOrStartDigest).mockImplementation(async (date) => (date === day ? structuredClone(job) : null));
    db.findOne.mockImplementation(async () => structuredClone(job));
    db.updateOne.mockImplementation(async (filter, update) => {
      const fields: Record<string, unknown> = { ...job };
      if (Object.entries(filter).some(([field, value]) => fields[field] !== value)) return { modifiedCount: 0 };
      Object.assign(fields, update.$set);
      for (const [key, value] of Object.entries(update.$inc ?? {})) fields[key] = Number(fields[key]) + Number(value);
      for (const key of Object.keys(update.$unset ?? {})) delete fields[key];
      job = fields as DigestJob;
      return { modifiedCount: 1 };
    });
    send.mockResolvedValue({ message_id: 1 });
  });
  afterEach(() => vi.useRealTimers());

  it('retries only the rejected page, then marks exactly the frozen snapshot done', async () => {
    send.mockResolvedValueOnce({ message_id: 1 }).mockRejectedValueOnce(new GrammyError('rate limit', { ok: false, error_code: 429, description: 'rate limit' }, 'sendMessage', {}));
    await sendPendingWhatsAppDigests(bot);
    expect(job).toMatchObject({ state: 'ready', page: 1 });
    expect(markBatchDigested).not.toHaveBeenCalled();
    await sendPendingWhatsAppDigests(bot);
    expect(send.mock.calls.map(([owner, text]) => [owner, text.split('\n\n').at(-1)])).toEqual([
      [456, 'first'],
      [456, 'second'],
      [456, 'second'],
    ]);
    expect(markBatchDigested).toHaveBeenCalledWith(['abc']);
    expect(
      vi
        .mocked(getOrStartDigest)
        .mock.calls.slice(0, 8)
        .map(([date]) => date),
    ).toEqual(['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01']);
  });
  it('closes the day at midnight without starting the next one, then erases the text', async () => {
    await sendPendingWhatsAppDigests(bot);
    expect(getOrStartDigest).not.toHaveBeenCalledWith('2026-12-02');
    expect(eraseDigestedBefore).toHaveBeenCalledExactlyOnceWith('2026-12-02');
  });
  it('covers today during the day, only up to the start of the run, and keeps the text', async () => {
    const now = new Date('2026-12-01T10:00Z');
    vi.setSystemTime(now);
    job = { ...job, changedAt: now, pages: [{ text: '', actions: [], recaps: ['recap'], facts: [fact] }] };
    views.findOneAndUpdate.mockImplementation(async (_, update) => update.$setOnInsert);
    await sendPendingWhatsAppDigests(bot);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toContain('2026-12-01 · 12:00');
    expect(readBatch).toHaveBeenCalledWith(day, now);
    expect(eraseDigestedBefore).toHaveBeenCalledExactlyOnceWith(day);
  });
  it('passes earlier messages to the briefing and suggests writing only in saved chats the owner turned suggestions on for', async () => {
    const message = (contactId: string, time: string, text: string) => ({
      ...{ _id: text, day, done: false, expiresAt: new Date(), chatId: `${contactId}@lid`, contactId, chatName: contactId, sender: contactId, fromOwner: false, messageId: text },
      ...{ text, sentAt: new Date(`${day}T${time}Z`) },
    });
    job = { ...job, state: 'idle', pages: undefined, page: undefined, ids: undefined };
    vi.mocked(readBatch).mockResolvedValueOnce([message('dana', '10:10:00', 'yes'), message('dana', '10:20:00', 'when?'), message('off', '10:30:00', 'hi'), message('stranger', '10:40:00', 'sale')]);
    vi.mocked(getDigestedMessages).mockResolvedValue([message('dana', '09:50:00', 'dinner?')]);
    vi.mocked(getWhatsAppContact).mockImplementation(async (id) => ({ _id: id, suggestMessages: id !== 'off', updatedAt: new Date(), ...(id !== 'stranger' && { savedName: id }) }));
    const suggestion = (contactId: string) => ({ contactId, name: contactId, about: 'x' });
    vi.mocked(buildBriefing).mockResolvedValue([
      { text: '', actions: [], recaps: ['recap'], messages: [suggestion('dana'), suggestion('off'), suggestion('stranger'), suggestion('1@g.us')], chats: [] },
    ]);
    views.findOneAndUpdate.mockImplementation(async (_, update) => update.$setOnInsert);
    await sendPendingWhatsAppDigests(bot);
    expect(getDigestedMessages).toHaveBeenCalledWith(day, ['dana@lid', 'dana', 'off@lid', 'off', 'stranger@lid', 'stranger']);
    expect(vi.mocked(buildBriefing).mock.calls[0][6]?.get('dana')).toContain('dinner?');
    expect(views.findOneAndUpdate.mock.calls[0][1].$setOnInsert.messages).toEqual([suggestion('dana'), suggestion('1@g.us')]);
    expect(markBatchDigested).toHaveBeenCalledWith(['yes', 'when?', 'hi', 'sale']);
  });
  it('quarantines unknown acceptance and does not replay even across concurrent runs', async () => {
    send.mockRejectedValueOnce(new Error('connection reset'));
    await Promise.all([sendPendingWhatsAppDigests(bot), sendPendingWhatsAppDigests(bot)]);
    await sendPendingWhatsAppDigests(bot);
    expect(job.state).toBe('unknown');
    expect(send).toHaveBeenCalledTimes(1);
    expect(markBatchDigested).not.toHaveBeenCalled();
  });
  it('recovers accepted pages after a restart without sending them again', async () => {
    job = { ...job, state: 'accepted', page: 1, telegramId: 123 };
    await sendPendingWhatsAppDigests(bot);
    expect(send).not.toHaveBeenCalled();
    expect(markBatchDigested).toHaveBeenCalledWith(['abc']);
  });
  it('retains the recap for navigation but sends only the action screen', async () => {
    job = { ...job, pages: [{ text: '', actions: [], recaps: ['A link shared in the group'], facts: [fact] }] };
    views.findOneAndUpdate.mockImplementation(async (_, update) => update.$setOnInsert);
    await sendPendingWhatsAppDigests(bot);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).not.toContain('A link');
    expect(send.mock.calls[0][2].reply_markup.inline_keyboard.flat()[0].callback_data).toMatch(/^wd:.*:k:0$/);
    expect(send.mock.calls[0][2].reply_markup.inline_keyboard.flat().at(-1).callback_data).toMatch(/^wd:.*:r:0$/);
    expect(markBatchDigested).toHaveBeenCalledWith(['abc']);
  });
  it.each([
    { name: 'there are no suggestions', actions: [] },
    { name: 'the only suggestion is already in the past', actions: [{ type: 'reminder' as const, title: 'Dinner', localStart: '2026-12-01T20:00', localEnd: null }] },
  ])('sends nothing when $name, but still counts the messages as covered', async ({ actions }) => {
    job = { ...job, pages: [{ text: '', actions, recaps: ['recap'], messages: [], followUps: [], facts: [] }] };
    await sendPendingWhatsAppDigests(bot);
    expect(send).not.toHaveBeenCalled();
    expect(markBatchDigested).toHaveBeenCalledExactlyOnceWith(['abc']);
    expect(job.state).toBe('idle');
  });
  it('attaches future approvals to the correct owner-only page and reuses the secretary callback', async () => {
    const action = { type: 'reminder' as const, title: 'Dinner', localStart: '2026-12-02T20:00', localEnd: null };
    job = { ...job, pages: [{ text: 'summary', actions: [action, { ...action, localStart: '2026-12-01T20:00' }] }] };
    await sendPendingWhatsAppDigests(bot);
    const ops = approvals.bulkWrite.mock.calls[0][0];
    expect(ops).toHaveLength(1);
    const record = ops[0].updateOne.update.$setOnInsert;
    expect(record).toMatchObject({ ownerChatId: 456, instruction: `wa:create:v1:${JSON.stringify(action)}` });
    expect(send.mock.calls[0][2].reply_markup.inline_keyboard[0][0].callback_data).toBe(`sec:act:${record.shortId}`);
    expect(approvals.updateMany.mock.calls[0][1]).toEqual({ $set: { messageId: 1 } });
  });
});
