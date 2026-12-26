import type { Context } from 'grammy';
import { ObjectId } from 'mongodb';
import { MY_USER_ID } from '@core/config';
import { deleteEvent, getEvent, updateEvent } from '@services/google-calendar';
import { deleteReminder, getReminderById, updateReminder } from '@shared/reminders';
import type { Reminder } from '@shared/reminders';
import { handleReceiptCallback } from './receipt-actions';
import { buildReceiptKeyboard, buildReceipts, buildReceiptText } from './receipt-view';

vi.mock('@core/config', async (importOriginal) => ({ ...(await importOriginal<object>()), MY_USER_ID: 1 }));
vi.mock('@services/google-calendar', () => ({ deleteEvent: vi.fn(), getEvent: vi.fn(), updateEvent: vi.fn() }));
vi.mock('@shared/reminders', () => ({ deleteReminder: vi.fn(), getReminderById: vi.fn(), updateReminder: vi.fn() }));

const REMINDER_ID = 'c'.repeat(24);
const DUE = '2030-05-12T07:00:00.000Z';
const REMINDER_RESULT = { toolName: 'smart_reminders', data: { success: true, reminderId: REMINDER_ID, reminder: { id: REMINDER_ID, message: 'Call the garage', dueDate: DUE } } };
const EVENT_RESULT = { toolName: 'calendar', data: { link: 'https://calendar', event: { id: 'event1', title: 'Dentist', start: '2030-05-12T10:00:00+03:00' } } };

const labels = (start: string) =>
  buildReceiptKeyboard({ kind: 'event', id: 'x', title: 'x', start })
    .inline_keyboard.flat()
    .map(({ text }) => text);

describe('buildReceipts()', () => {
  it('should build a receipt for each created reminder and event', () => {
    expect(buildReceipts([REMINDER_RESULT, EVENT_RESULT])).toEqual([
      { kind: 'reminder', id: REMINDER_ID, title: 'Call the garage', start: DUE },
      { kind: 'event', id: 'event1', title: 'Dentist', start: '2030-05-12T10:00:00+03:00' },
    ]);
  });

  it.each([
    { name: 'a failed reminder', result: { toolName: 'smart_reminders', data: { success: false, error: 'x' } } },
    { name: 'an edited reminder', result: { toolName: 'smart_reminders', data: { success: true, reminder: REMINDER_RESULT.data.reminder } } },
    { name: 'an updated event', result: { toolName: 'calendar', data: { event: EVENT_RESULT.data.event } } },
    { name: 'a sent email', result: { toolName: 'gmail', data: { success: true } } },
    { name: 'a text error', result: { toolName: 'calendar', data: 'Error: boom' } },
  ])('should not build one for $name', ({ result }) => {
    expect(buildReceipts([result])).toEqual([]);
  });

  it('should show the time, or the date of an all-day event', () => {
    expect(buildReceiptText({ kind: 'reminder', id: '1', title: 'Call', start: DUE })).toEqual('⏰ Call\nיום ראשון, 12 במאי, 10:00');
    expect(buildReceiptText({ kind: 'event', id: '1', title: 'Trip', start: '2030-05-12' })).toEqual('📅 Trip\n12/05/2030, כל היום');
  });

  it('should offer the delay only when there is a time', () => {
    expect(labels(DUE)).toHaveLength(3);
    expect(labels('2030-05-12')).toHaveLength(2);
  });
});

describe('handleReceiptCallback()', () => {
  const ctx = { answerCallbackQuery: vi.fn(), editMessageText: vi.fn(), reply: vi.fn() };
  const tap = (data: string, userId = MY_USER_ID) => handleReceiptCallback({ ...ctx, from: { id: userId }, callbackQuery: { data, message: { text: '⏰ Call the garage' } } } as unknown as Context);
  const reminder: Reminder = { _id: new ObjectId(REMINDER_ID), chatId: MY_USER_ID, message: 'Call the garage', dueDate: new Date(DUE), status: 'pending', createdAt: new Date() };

  beforeEach(() => {
    vi.resetAllMocks();
    ctx.editMessageText.mockResolvedValue(true);
    ctx.answerCallbackQuery.mockResolvedValue(true);
  });

  it('should delete the reminder on undo', async () => {
    vi.mocked(deleteReminder).mockResolvedValue(true);
    await tap(`receipt:undo:reminder:${REMINDER_ID}`);
    expect(deleteReminder).toHaveBeenCalledExactlyOnceWith(REMINDER_ID, MY_USER_ID);
    expect(ctx.editMessageText).toHaveBeenCalledWith('↩️ בוטל\n\n⏰ Call the garage');
  });

  it('should delete the event on undo, once', async () => {
    vi.mocked(getEvent).mockResolvedValueOnce({ summary: 'Dentist', start: {}, end: {} }).mockResolvedValueOnce({ summary: 'Dentist', start: {}, end: {}, status: 'cancelled' });
    await tap('receipt:undo:event:event1');
    await tap('receipt:undo:event:event1');
    expect(deleteEvent).toHaveBeenCalledExactlyOnceWith('event1');
  });

  it('should move the reminder an hour later and keep the buttons', async () => {
    vi.mocked(getReminderById).mockResolvedValue(reminder);
    await tap(`receipt:later:reminder:${REMINDER_ID}`);
    expect(updateReminder).toHaveBeenCalledWith(REMINDER_ID, MY_USER_ID, { dueDate: new Date('2030-05-12T08:00:00.000Z') });
    expect(ctx.editMessageText).toHaveBeenCalledWith(expect.stringContaining('11:00'), { reply_markup: expect.anything() });
  });

  it('should not move a reminder that was already sent', async () => {
    vi.mocked(getReminderById).mockResolvedValue({ ...reminder, notifiedAt: new Date() });
    await tap(`receipt:later:reminder:${REMINDER_ID}`);
    expect(updateReminder).not.toHaveBeenCalled();
  });

  it('should move both ends of an event and keep its time zone', async () => {
    const time = (dateTime: string) => ({ dateTime, timeZone: 'Asia/Jerusalem' });
    vi.mocked(getEvent).mockResolvedValue({ summary: 'Dentist', start: time('2030-05-12T10:00:00+03:00'), end: time('2030-05-12T11:00:00+03:00') });
    await tap('receipt:later:event:event1');
    expect(updateEvent).toHaveBeenCalledWith('event1', { start: time('2030-05-12T08:00:00.000Z'), end: time('2030-05-12T09:00:00.000Z') });
  });

  it('should ask what to change in a message the user replies to', async () => {
    await tap(`receipt:edit:reminder:${REMINDER_ID}`);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('⏰ Call the garage'), { reply_markup: expect.objectContaining({ force_reply: true }) });
  });

  it('should say so when the action fails', async () => {
    vi.mocked(deleteReminder).mockRejectedValue(new Error('db down'));
    await tap(`receipt:undo:reminder:${REMINDER_ID}`);
    expect(ctx.editMessageText).not.toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith(expect.objectContaining({ show_alert: true }));
  });

  it('should ignore anyone but the owner', async () => {
    await tap(`receipt:undo:reminder:${REMINDER_ID}`, MY_USER_ID + 1);
    expect(deleteReminder).not.toHaveBeenCalled();
  });
});
