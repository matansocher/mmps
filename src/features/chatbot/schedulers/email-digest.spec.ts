import type { Bot } from 'grammy';
import { ObjectId } from 'mongodb';
import { MY_USER_ID } from '@core/config';
import { fetchFullEmails, isLatestInThread, listMessageIds } from '@services/gmail';
import { type CalendarEvent, listEvents } from '@services/google-calendar';
import { getResponse } from '@services/openai';
import type { ChatbotService } from '../chatbot.service';
import { getPassedEmailIds, getProposedEmailStatuses } from '../email-cleanup';
import { createEmailDigest, deleteEmailDigest, setEmailDigestMessageId } from '../email-digest';
import { getScannedEmailIds, markEmailsScanned } from '../email-events';
import { emailDigest, toEventDetails } from './email-digest';

vi.mock('@services/gmail', () => ({ fetchFullEmails: vi.fn(), isLatestInThread: vi.fn(), listMessageIds: vi.fn() }));
vi.mock('@services/google-calendar', () => ({ createEvent: vi.fn(), listEvents: vi.fn() }));
vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));
vi.mock('../email-cleanup', () => ({ getPassedEmailIds: vi.fn(), getProposedEmailStatuses: vi.fn() }));
vi.mock('../email-digest', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../email-digest')>()),
  createEmailDigest: vi.fn(),
  deleteEmailDigest: vi.fn(),
  setEmailDigestMessageId: vi.fn(),
}));
vi.mock('../email-events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../email-events')>()),
  getScannedEmailIds: vi.fn(),
  markEmailsScanned: vi.fn(),
}));

const NOW = new Date('2026-05-10T09:00:00Z');
const DIGEST_ID = new ObjectId();
const sendMessage = vi.fn();
const bot = { api: { sendMessage } } as unknown as Bot;
const chatbotService = { recordProactiveMessage: vi.fn() } as unknown as ChatbotService;

const EVENT = { title: 'Dentist', date: '2026-05-12', startTime: '18:00', endDate: null, endTime: null, location: 'Tel Aviv', description: null };

function email(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    threadId: `thread-${id}`,
    from: `sender-${id}@example.com`,
    subject: `Subject ${id}`,
    date: 'Sun, 10 May 2026 08:00:00 +0300',
    snippet: '',
    bodyText: `Body ${id}`,
    attachments: [],
    ...overrides,
  };
}

function scan(id: string, overrides: Record<string, unknown> = {}) {
  return { id, isSensitive: false, isImportant: false, summary: `Summary ${id}`, event: null, reminder: null, needsReply: false, ...overrides };
}

// Gmail lists the newest first.
function mockInbox({ ids, unread = [], emails = {} }: { ids: string[]; unread?: string[]; emails?: Record<string, Record<string, unknown>> }) {
  vi.mocked(listMessageIds).mockImplementation(async (query) => (query.includes('is:unread') ? unread : ids));
  vi.mocked(fetchFullEmails).mockImplementation(async (fetched) => fetched.map((id) => email(id, emails[id])));
}

const mockScan = (...results: ReturnType<typeof scan>[]) => vi.mocked(getResponse).mockResolvedValue({ id: 'r', result: { results } });
const digestItems = () => vi.mocked(createEmailDigest).mock.calls.map(([items]) => items);
const scannedIds = () =>
  vi
    .mocked(markEmailsScanned)
    .mock.calls.flatMap(([ids]) => ids)
    .sort();

describe('toEventDetails()', () => {
  it('should return null for non-events, malformed dates and past events', () => {
    expect(toEventDetails(null, NOW)).toEqual(null);
    expect(toEventDetails({ ...EVENT, date: '12/05/2026' }, NOW)).toEqual(null);
    expect(toEventDetails({ ...EVENT, date: '2026-05-09' }, NOW)).toEqual(null);
  });

  it('should keep a multi-day event that started in the past but ends in the future', () => {
    expect(toEventDetails({ ...EVENT, date: '2026-05-08', endDate: '2026-05-11', startTime: null }, NOW)?.endDate).toEqual('2026-05-11');
  });

  it('should drop invalid times and an end time without a start time', () => {
    expect(toEventDetails({ ...EVENT, startTime: '25:00', endTime: '20:00' }, NOW)).toEqual({ ...EVENT, startTime: null });
  });
});

describe('emailDigest()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    vi.mocked(getScannedEmailIds).mockResolvedValue(new Set());
    vi.mocked(getProposedEmailStatuses).mockResolvedValue(new Map());
    vi.mocked(getPassedEmailIds).mockResolvedValue(new Set());
    vi.mocked(listEvents).mockResolvedValue([]);
    vi.mocked(isLatestInThread).mockResolvedValue(true);
    vi.mocked(createEmailDigest).mockImplementation(async (items) => ({ _id: DIGEST_ID, items, createdAt: NOW }));
    sendMessage.mockResolvedValue({ message_id: 42 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should send one digest with suggestions first and skip emails with nothing to show', async () => {
    mockInbox({ ids: ['a', 'b', 'c', 'd'] });
    mockScan(scan('d', { needsReply: true }), scan('a', { isImportant: true }), scan('b'), scan('c', { event: EVENT, reminder: { text: 'Pay', dueAt: '2026-05-11T09:00' } }));

    await emailDigest(bot, chatbotService);

    expect(digestItems().map((items) => items.map(({ emailId }) => emailId))).toEqual([['c', 'd', 'a']]);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    const [chatId, text] = sendMessage.mock.calls[0];
    expect(chatId).toEqual(MY_USER_ID);
    expect(setEmailDigestMessageId).toHaveBeenCalledWith(DIGEST_ID, 42);
    expect(chatbotService.recordProactiveMessage).toHaveBeenCalledWith(MY_USER_ID, text, 'email-digest', { untrusted: true });
    expect(scannedIds()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('should send nothing when there are only recaps, and not scan them again', async () => {
    mockInbox({ ids: ['a'] });
    mockScan(scan('a', { isImportant: true }));

    await emailDigest(bot, chatbotService);

    expect(sendMessage).not.toHaveBeenCalled();
    expect(scannedIds()).toEqual(['a']);
  });

  it('should read only new emails that are not suspected, and unread ones only after the spam filter passed them', async () => {
    mockInbox({ ids: ['scanned', 'pending', 'kept', 'passed', 'unchecked', 'opened'], unread: ['pending', 'kept', 'passed', 'unchecked'] });
    vi.mocked(getScannedEmailIds).mockResolvedValue(new Set(['scanned']));
    vi.mocked(getProposedEmailStatuses).mockResolvedValue(
      new Map([
        ['pending', 'pending'],
        ['kept', 'kept'],
      ]),
    );
    vi.mocked(getPassedEmailIds).mockResolvedValue(new Set(['passed']));
    mockScan(scan('kept'), scan('passed'), scan('opened'));

    await emailDigest(bot, chatbotService);

    expect(vi.mocked(fetchFullEmails).mock.calls).toEqual([[['kept', 'passed', 'opened']]]);
  });

  test.each(['Your verification code is 123456', 'Reset your password', 'OTP for your login', 'קוד אימות לחשבון', 'איפוס סיסמה'])(
    'should never send "%s" to the model or the digest',
    async (subject) => {
      mockInbox({ ids: ['a'], emails: { a: { subject } } });

      await emailDigest(bot, chatbotService);

      expect(getResponse).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
      expect(scannedIds()).toEqual(['a']);
    },
  );

  it('should drop emails the model flags as sensitive', async () => {
    mockInbox({ ids: ['a'] });
    mockScan(scan('a', { isSensitive: true, isImportant: true, needsReply: true }));

    await emailDigest(bot, chatbotService);

    expect(sendMessage).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'the thread was already answered', from: 'dana@example.com', latest: async () => false },
    { name: 'the thread could not be read', from: 'dana@example.com', latest: async () => Promise.reject(new Error('Gmail down')) },
    { name: 'the sender is automated', from: 'Shop <no-reply@example.com>', latest: async () => true },
  ])('should not ask for a reply when $name', async ({ from, latest }) => {
    mockInbox({ ids: ['a'], emails: { a: { from } } });
    vi.mocked(isLatestInThread).mockImplementation(latest);
    mockScan(scan('a', { needsReply: true }));

    await emailDigest(bot, chatbotService);

    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should not suggest an event that is already on the calendar', async () => {
    mockInbox({ ids: ['a'] });
    mockScan(scan('a', { event: EVENT }));
    vi.mocked(listEvents).mockResolvedValue([{ summary: 'dentist' } as CalendarEvent]);

    await emailDigest(bot, chatbotService);

    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should remove links that came from an email', async () => {
    mockInbox({ ids: ['a'] });
    mockScan(scan('a', { summary: 'Pay at https://evil.example/pay now', reminder: { text: 'Pay www.evil.example', dueAt: null } }));

    await emailDigest(bot, chatbotService);

    expect(digestItems()[0][0]).toMatchObject({ summary: 'Pay at now', reminder: { text: 'Pay' } });
  });

  it('should scan a failed batch again on the next run', async () => {
    mockInbox({ ids: ['a'] });
    mockScan(scan('unknown', { needsReply: true }));

    await emailDigest(bot, chatbotService);

    expect(scannedIds()).toEqual([]);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should drop the digest and scan its emails again when the message could not be sent', async () => {
    mockInbox({ ids: ['a'] });
    mockScan(scan('a', { needsReply: true }));
    sendMessage.mockRejectedValue(new Error('Telegram down'));

    await emailDigest(bot, chatbotService);

    expect(deleteEmailDigest).toHaveBeenCalledWith(DIGEST_ID);
    expect(scannedIds()).toEqual([]);
  });
});
