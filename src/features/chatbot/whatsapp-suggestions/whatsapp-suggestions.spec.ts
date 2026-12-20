import type { Bot } from 'grammy';
import { ObjectId } from 'mongodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MY_USER_ID } from '@core/config';
import { listEvents } from '@services/google-calendar';
import { getResponse } from '@services/openai';
import { listLinkedGroups } from '@services/whatsapp/linked-sender';
import { getOpenRecipientReminders, getReminderById, type Reminder, updateReminderStatus } from '@shared/reminders';
import { claimWhatsAppFollowUp, createWhatsAppNudge, findSavedPeople, getDueWhatsAppFollowUps, getPersonFacts, getWhatsAppContact, type WhatsAppContact } from '@shared/whatsapp-outbox';
import { getTodayDirectMessages } from '../whatsapp/digest.repository';
import { closeAnsweredReminders } from './answered-reminders';
import { pickGroup, suggestEventMessages } from './event-messages';
import { suggestFollowUps } from './follow-ups';
import { addOpenChatButtons } from './reminder-message';

vi.mock('@core/config', async (original) => ({ ...(await original<typeof import('@core/config')>()), MY_USER_ID: 7 }));
vi.mock('@services/google-calendar', () => ({ listEvents: vi.fn() }));
vi.mock('@shared/reminders', () => ({ createReminder: vi.fn(), getOpenRecipientReminders: vi.fn(), getReminderById: vi.fn(), updateReminderStatus: vi.fn() }));
vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));
vi.mock('@services/whatsapp/linked-sender', () => ({ listLinkedGroups: vi.fn(), sendLinkedMessage: vi.fn(), WhatsAppNotSentError: class extends Error {} }));
vi.mock('../whatsapp/digest.repository', async (original) => ({ ...(await original<typeof import('../whatsapp/digest.repository')>()), getTodayDirectMessages: vi.fn() }));
vi.mock('@shared/whatsapp-outbox', async () => ({
  ...(await vi.importActual<typeof import('@shared/whatsapp-outbox/utils')>('@shared/whatsapp-outbox/utils')),
  claimWhatsAppFollowUp: vi.fn(),
  createWhatsAppNudge: vi.fn(),
  findSavedPeople: vi.fn(),
  getDueWhatsAppFollowUps: vi.fn(),
  getPersonFacts: vi.fn(),
  getWhatsAppContact: vi.fn(),
}));

const NOW = new Date('2026-12-14T08:00:00+02:00');
const contact = (name: string): WhatsAppContact => ({ _id: `${name}@s.whatsapp.net`, savedName: name, updatedAt: NOW });
const person = (...names: string[]) => names.map((name) => ({ chatId: `${name}@s.whatsapp.net`, name, kind: 'person' as const }));
const group = (name: string, ...members: string[]) => ({ chatId: `${name}@g.us`, name, memberIds: ['me', ...members].map((member) => `${member}@s.whatsapp.net`) });

const sendMessage = vi.fn();
const editMessageReplyMarkup = vi.fn();
const bot = { api: { sendMessage, editMessageReplyMarkup } } as unknown as Bot;
const recorder = { recordProactiveMessage: vi.fn() };
const answer = (result: unknown) => vi.mocked(getResponse).mockResolvedValue({ id: 'r', result });
const suggestedTo = () => vi.mocked(createWhatsAppNudge).mock.calls.map(([{ recipient }]) => recipient.name);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('WHATSAPP_DIGEST_ENABLED', 'true');
  vi.mocked(createWhatsAppNudge).mockImplementation(async (data) => ({ ...data, _id: new ObjectId(), handled: false, expiresAt: NOW }));
  vi.mocked(getPersonFacts).mockResolvedValue([]);
  vi.mocked(findSavedPeople).mockImplementation(async (names) => names.filter((name) => ['Dana', 'Yossi'].includes(name)).map(contact));
});
afterEach(() => vi.unstubAllEnvs());

describe('pickGroup()', () => {
  it('should pick the smallest group holding everyone', () => {
    const groups = [group('Big', 'Dana', 'Yossi', 'a', 'b'), group('Close', 'Dana', 'Yossi'), group('Partial', 'Dana')];
    expect(pickGroup([person('Dana'), person('Yossi')], groups)?.name).toEqual('Close');
  });

  it('should use membership to settle an ambiguous name', () => {
    expect(pickGroup([person('Dana', 'DanaB'), person('Yossi')], [group('G', 'DanaB', 'Yossi')])?.name).toEqual('G');
  });

  it.each([
    { name: 'a much wider group', people: [person('Dana'), person('Yossi')], groups: [group('Building', 'Dana', 'Yossi', 'a', 'b', 'c')] },
    { name: 'a single person', people: [person('Dana')], groups: [group('G', 'Dana')] },
    { name: 'a group missing someone', people: [person('Dana'), person('Yossi')], groups: [group('G', 'Dana')] },
  ])('should not pick $name', ({ people, groups }) => {
    expect(pickGroup(people, groups)).toBeUndefined();
  });
});

describe('suggestEventMessages()', () => {
  const plan = (...names: string[]) => answer({ events: [{ id: 'event-1', people: names.map((name) => ({ names: [name] })) }] });

  beforeEach(() => {
    vi.mocked(listEvents).mockResolvedValue([{ summary: 'Dinner', start: { dateTime: '2026-12-14T20:00:00+02:00' }, end: {} }]);
    vi.mocked(listLinkedGroups).mockResolvedValue([group('Friends', 'Dana', 'Yossi')]);
    vi.mocked(getWhatsAppContact).mockResolvedValue({ ...contact('Friends'), suggestMessages: true });
  });

  it('should suggest the shared group instead of each person', async () => {
    plan('Dana', 'Yossi');
    await suggestEventMessages(bot, recorder, NOW);
    expect(createWhatsAppNudge).toHaveBeenCalledOnce();
    expect(vi.mocked(createWhatsAppNudge).mock.calls[0][0]).toEqual({
      recipient: { chatId: 'Friends@g.us', name: 'Friends', kind: 'group' },
      about: 'Dinner (20:00)',
      deadline: new Date('2026-12-14T20:00:00+02:00'),
    });
    expect(sendMessage.mock.calls[0][1]).toContain('20:00 · Dinner');
  });

  it('should remind the owner of saved facts', async () => {
    plan('Dana');
    vi.mocked(getPersonFacts).mockResolvedValue([{ _id: new ObjectId(), chatId: 'Dana@s.whatsapp.net', name: 'Dana', fact: 'אלרגיה לאגוזים', createdAt: NOW }]);
    await suggestEventMessages(bot, recorder, NOW);
    expect(getPersonFacts).toHaveBeenCalledWith(['Dana@s.whatsapp.net']);
    expect(sendMessage.mock.calls[0][1]).toContain('🧠 Dana · אלרגיה לאגוזים');
  });

  it('should offer each person when there is no shared group or groups are unavailable', async () => {
    plan('Dana', 'Yossi');
    vi.mocked(listLinkedGroups).mockRejectedValue(new Error('offline'));
    await suggestEventMessages(bot, recorder, NOW);
    expect(suggestedTo()).toEqual(['Dana', 'Yossi']);
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(recorder.recordProactiveMessage).toHaveBeenCalledExactlyOnceWith(expect.any(Number), expect.any(String), 'whatsapp-suggestion', { untrusted: true });
  });

  it('should stay silent when nobody is in the contacts', async () => {
    plan('Stranger');
    await suggestEventMessages(bot, recorder, NOW);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should skip a group the owner did not turn suggestions on for', async () => {
    plan('Dana', 'Yossi');
    vi.mocked(getWhatsAppContact).mockResolvedValue(contact('Friends'));
    await suggestEventMessages(bot, recorder, NOW);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should ignore events that already started or were cancelled', async () => {
    vi.mocked(listEvents).mockResolvedValue([
      { summary: 'Breakfast', start: { dateTime: '2026-12-14T07:30:00+02:00' }, end: {} },
      { summary: 'Lunch', start: { dateTime: '2026-12-14T13:00:00+02:00' }, end: {}, status: 'cancelled' },
    ]);
    await suggestEventMessages(bot, recorder, NOW);
    expect(getResponse).not.toHaveBeenCalled();
  });
});

describe('addOpenChatButtons()', () => {
  const reminder: Reminder = { _id: new ObjectId(), chatId: MY_USER_ID, message: 'Ask Dana about the keys', dueDate: NOW, status: 'pending', createdAt: NOW };

  beforeEach(() => {
    vi.mocked(getReminderById).mockResolvedValue(reminder);
  });

  it('should add the chat to the reminder and keep its own buttons', async () => {
    answer({ people: [{ names: ['Dana'] }] });
    await addOpenChatButtons(bot, reminder, 5);
    expect(editMessageReplyMarkup).toHaveBeenCalledExactlyOnceWith(MY_USER_ID, 5, expect.anything());
    expect(JSON.stringify(editMessageReplyMarkup.mock.calls[0][2])).toMatch(/wa\.me\/.*reminder:done:/);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'nobody is mentioned', people: [], current: reminder },
    { name: 'the person is not in the contacts', people: [{ names: ['Stranger'] }], current: reminder },
    { name: 'the owner already snoozed it', people: [{ names: ['Dana'] }], current: { ...reminder, status: 'snoozed' as const } },
  ])('should leave the reminder alone when $name', async ({ people, current }) => {
    answer({ people });
    vi.mocked(getReminderById).mockResolvedValue(current);
    await addOpenChatButtons(bot, reminder, 5);
    expect(editMessageReplyMarkup).not.toHaveBeenCalled();
  });

  it('should never fail the reminder itself', async () => {
    vi.mocked(getResponse).mockRejectedValue(new Error('down'));
    await expect(addOpenChatButtons(bot, reminder, 5)).resolves.toBeUndefined();
  });

  it('should skip the model without WhatsApp, or when the person is already known', async () => {
    await addOpenChatButtons(bot, { ...reminder, recipient: { chatId: 'x', name: 'Dana', kind: 'person' } }, 5);
    vi.stubEnv('WHATSAPP_DIGEST_ENABLED', 'false');
    await addOpenChatButtons(bot, reminder, 5);
    expect(getResponse).not.toHaveBeenCalled();
  });
});

describe('closeAnsweredReminders()', () => {
  const [recipient] = person('Dana');
  const reminder = { _id: new ObjectId(), chatId: MY_USER_ID, message: 'Write to Dana', dueDate: NOW, recipient, status: 'pending' as const, createdAt: NOW };

  beforeEach(() => {
    vi.mocked(getOpenRecipientReminders).mockResolvedValue([reminder]);
  });

  it('should close a reminder once the owner wrote to the person', async () => {
    const ownerWroteAt = new Date(NOW.getTime() + 60_000);
    vi.mocked(getWhatsAppContact).mockResolvedValue({ ...contact('Dana'), ownerWroteAt });
    await closeAnsweredReminders();
    expect(updateReminderStatus).toHaveBeenCalledExactlyOnceWith(reminder._id, MY_USER_ID, 'completed', ownerWroteAt);
  });

  it.each([
    { name: 'the owner only wrote before it was set', activity: { ownerWroteAt: new Date(NOW.getTime() - 60_000) } },
    { name: 'only the other person wrote', activity: { lastMessageAt: new Date(NOW.getTime() + 60_000) } },
  ])('should keep it when $name', async ({ activity }) => {
    vi.mocked(getWhatsAppContact).mockResolvedValue({ ...contact('Dana'), ...activity });
    await closeAnsweredReminders();
    expect(updateReminderStatus).not.toHaveBeenCalled();
  });

  it('should never stop other reminders from going out', async () => {
    vi.mocked(getOpenRecipientReminders).mockRejectedValue(new Error('down'));
    await expect(closeAnsweredReminders()).resolves.toBeUndefined();
  });
});

describe('suggestFollowUps()', () => {
  const evening = new Date('2026-12-15T20:00:00+02:00');
  const [recipient] = person('Yossi');
  const said = (chatId: string, text: string) => ({ chatId, chatName: 'x', sender: 'x', fromOwner: false, messageId: text, sentAt: evening, text });

  beforeEach(() => {
    vi.mocked(getDueWhatsAppFollowUps).mockResolvedValue([{ _id: new ObjectId(), recipient, event: 'ראיון עבודה', date: '2026-12-15', done: false, expiresAt: evening }]);
    vi.mocked(getTodayDirectMessages).mockResolvedValue([said(recipient.chatId, 'mine'), said('other@s.whatsapp.net', 'private')]);
    vi.mocked(claimWhatsAppFollowUp).mockResolvedValue(true);
    vi.mocked(getWhatsAppContact).mockResolvedValue({ ...contact('Yossi'), suggestMessages: true });
  });

  it('should suggest writing on the day itself, reading only that chat', async () => {
    answer({ alreadyDiscussed: false });
    await suggestFollowUps(bot, recorder, evening);
    expect(getDueWhatsAppFollowUps).toHaveBeenCalledWith('2026-12-13', '2026-12-15');
    expect(suggestedTo()).toEqual(['Yossi']);
    const { input } = vi.mocked(getResponse).mock.calls[0][0];
    expect(input).toContain('mine');
    expect(input).not.toContain('private');
  });

  it('should close it silently when they already talked about it', async () => {
    answer({ alreadyDiscussed: true });
    await suggestFollowUps(bot, recorder, evening);
    expect(claimWhatsAppFollowUp).toHaveBeenCalledOnce();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should keep it for the next evening when the model fails, and skip contacts without suggestions', async () => {
    vi.mocked(getResponse).mockRejectedValue(new Error('down'));
    await suggestFollowUps(bot, recorder, evening);
    vi.mocked(getWhatsAppContact).mockResolvedValue(contact('Yossi'));
    await suggestFollowUps(bot, recorder, evening);
    expect(getResponse).toHaveBeenCalledOnce();
    expect(claimWhatsAppFollowUp).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
