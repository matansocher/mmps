import { type Bot, GrammyError } from 'grammy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendPendingWhatsAppDigests } from './delivery';
import { type DigestJob, eraseDigestedBefore, getOrStartDigest, markBatchDigested, readBatch } from './digest.repository';

const db = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn() }));
const approvals = vi.hoisted(() => ({ bulkWrite: vi.fn(), updateMany: vi.fn() }));
const views = vi.hoisted(() => ({ findOneAndUpdate: vi.fn() }));
vi.mock('@core/config', async (original) => ({ ...(await original()), MY_USER_ID: 456 }));
vi.mock('./digest.repository', async (original) => ({
  ...(await original()),
  digestJobs: () => db,
  digestViews: () => views,
  approvalActions: () => approvals,
  getOrStartDigest: vi.fn(),
  readBatch: vi.fn(async () => []),
  markBatchDigested: vi.fn(),
  eraseDigestedBefore: vi.fn(),
}));

describe('WhatsApp digest outbox', () => {
  const day = '2026-12-01';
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
    job = { ...job, changedAt: now, pages: [{ text: '', actions: [], recaps: ['recap'] }] };
    views.findOneAndUpdate.mockImplementation(async (_, update) => update.$setOnInsert);
    await sendPendingWhatsAppDigests(bot);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toContain('2026-12-01 · 12:00');
    expect(readBatch).toHaveBeenCalledWith(day, now);
    expect(eraseDigestedBefore).toHaveBeenCalledExactlyOnceWith(day);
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
  it('retains the recap for navigation but sends only the action screen, even on a quiet day', async () => {
    job = { ...job, pages: [{ text: '', actions: [], recaps: ['A link shared in the group'] }] };
    views.findOneAndUpdate.mockImplementation(async (_, update) => update.$setOnInsert);
    await sendPendingWhatsAppDigests(bot);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).not.toContain('A link');
    expect(send.mock.calls[0][2].reply_markup.inline_keyboard.flat()[0].callback_data).toMatch(/^wd:.*:r:0$/);
    expect(markBatchDigested).toHaveBeenCalledWith(['abc']);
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
