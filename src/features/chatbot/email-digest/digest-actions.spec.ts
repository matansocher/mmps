import type { Context } from 'grammy';
import { ObjectId } from 'mongodb';
import { createEvent } from '@services/google-calendar';
import { createReminder } from '@shared/reminders';
import { handleEmailDigestCallback } from './digest-actions';
import { claimDigestAction, getEmailDigest, releaseDigestAction } from './digest.repository';
import type { EmailDigest } from './types';

vi.mock('@core/config', async (original) => ({ ...(await original<typeof import('@core/config')>()), MY_USER_ID: 7 }));
vi.mock('@services/google-calendar', () => ({ createEvent: vi.fn() }));
vi.mock('@shared/reminders', () => ({ createReminder: vi.fn() }));
vi.mock('./digest.repository', () => ({ claimDigestAction: vi.fn(), getEmailDigest: vi.fn(), releaseDigestAction: vi.fn() }));

const NOW = new Date('2026-05-10T09:00:00Z');
const DIGEST_URL = 'https://mail.google.com/mail/u/0/#all/t1';
const digest: EmailDigest = {
  _id: new ObjectId(),
  items: [
    {
      emailId: 'a',
      threadId: 't1',
      from: 'Dana <dana@example.com>',
      subject: 'Dinner_plans',
      summary: '',
      event: { title: 'Dinner', date: '2026-05-12', startTime: '20:00', endDate: null, endTime: null, location: null, description: null },
      reminder: { text: 'Pay *now*', dueAt: '2026-05-12T10:00' },
      needsReply: true,
    },
    { emailId: 'b', threadId: 't2', from: 'b', subject: 'b', summary: '', reminder: { text: 'Renew', dueAt: null } },
  ],
  messageId: 42,
  createdAt: NOW,
};

async function tap(suffix: string, userId = 7) {
  const [action, ...rest] = suffix.split(':');
  const ctx = {
    from: { id: userId },
    callbackQuery: { data: ['emaildigest', action, digest._id.toHexString(), ...rest].join(':') },
    api: { editMessageText: vi.fn().mockResolvedValue(true) },
    answerCallbackQuery: vi.fn().mockResolvedValue(true),
    editMessageText: vi.fn().mockResolvedValue(true),
    editMessageReplyMarkup: vi.fn().mockResolvedValue(true),
    reply: vi.fn().mockResolvedValue(true),
  };
  await handleEmailDigestCallback(ctx as unknown as Context);
  return ctx;
}

describe('handleEmailDigestCallback()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    vi.mocked(getEmailDigest).mockResolvedValue(digest);
    vi.mocked(claimDigestAction).mockImplementation(async (_id, key) => ({ ...digest, claimed: { [key]: true } }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should add the event and refresh the digest', async () => {
    const ctx = await tap('event:0');

    expect(createEvent).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Dinner' }));
    expect(ctx.api.editMessageText).toHaveBeenCalledWith(7, 42, expect.stringContaining('✅ Dinner'), expect.anything());
  });

  it('should create a reminder at the suggested time, safe for Markdown and with a link to the email', async () => {
    await tap('reminder:0');

    expect(createReminder).toHaveBeenCalledWith({ chatId: 7, message: `Pay  now \n${DIGEST_URL}`, dueDate: new Date('2026-05-12T07:00:00Z') });
  });

  test.each(['reply:0', 'reminder:1'])('should ask for a time for %s', async (suffix) => {
    const ctx = await tap(suffix);

    expect(createReminder).not.toHaveBeenCalled();
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('When should I remind you?'), expect.anything());
  });

  it('should create the reply reminder at the picked time', async () => {
    const ctx = await tap('reply:0:tomorrow');

    expect(createReminder).toHaveBeenCalledWith({ chatId: 7, message: `Reply to Dana · Dinner plans\n${DIGEST_URL}`, dueDate: new Date('2026-05-11T06:00:00Z') });
    expect(ctx.editMessageText).toHaveBeenCalledWith(expect.stringContaining("✅ I'll remind you on Mon 11 May, 09:00"), expect.anything());
  });

  it('should offer new times when the picked one has passed', async () => {
    vi.setSystemTime(new Date('2026-05-10T18:00:00Z'));

    const ctx = await tap('reply:0:evening');

    expect(createReminder).not.toHaveBeenCalled();
    expect(ctx.editMessageReplyMarkup).toHaveBeenCalledOnce();
  });

  it('should do nothing on a second tap', async () => {
    vi.mocked(claimDigestAction).mockResolvedValue(null);

    await tap('event:0');

    expect(createEvent).not.toHaveBeenCalled();
  });

  it('should release the claim when the event could not be created', async () => {
    vi.mocked(createEvent).mockRejectedValue(new Error('Calendar down'));

    const ctx = await tap('event:0');

    expect(releaseDigestAction).toHaveBeenCalledWith(digest._id, 'event0');
    expect(ctx.api.editMessageText).not.toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: expect.any(String), show_alert: true });
  });

  it('should ignore other users', async () => {
    await tap('event:0', 8);

    expect(getEmailDigest).not.toHaveBeenCalled();
  });
});
