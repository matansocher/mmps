import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMongoCollection } from '@core/mongo';
import { scheduleReminderCheck } from '../schedule-reminder-check';
import { claimReminderForSending, createReminder, deleteReminder, getReminderById, getRemindersByUser, markReminderNotified, updateReminder, updateReminderStatus } from './reminder.repository';

vi.mock('@core/mongo', () => ({
  getMongoCollection: vi.fn(),
}));
vi.mock('../schedule-reminder-check', () => ({ scheduleReminderCheck: vi.fn() }));

describe('getRemindersByUser()', () => {
  const toArray = vi.fn();
  const sort = vi.fn(() => ({ toArray }));
  const find = vi.fn(() => ({ sort }));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getMongoCollection).mockReturnValue({ find } as never);
    toArray.mockResolvedValue([]);
  });

  it('should query only pending and snoozed reminders by default', async () => {
    await getRemindersByUser(123);

    expect(find).toHaveBeenCalledWith({
      chatId: 123,
      status: { $in: ['pending', 'snoozed'] },
    });
    expect(sort).toHaveBeenCalledWith({ dueDate: 1 });
  });

  it('should query all reminder statuses when completed reminders are included', async () => {
    await getRemindersByUser(123, true);

    expect(find).toHaveBeenCalledWith({ chatId: 123 });
    expect(sort).toHaveBeenCalledWith({ dueDate: 1 });
  });
});

describe('reminder repository ObjectId handling', () => {
  const findOne = vi.fn();
  const updateOne = vi.fn();
  const deleteOne = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getMongoCollection).mockReturnValue({ findOne, updateOne, deleteOne } as never);
    findOne.mockResolvedValue(null);
    updateOne.mockResolvedValue({ modifiedCount: 1 });
    deleteOne.mockResolvedValue({ deletedCount: 1 });
  });

  it('converts a string id for read operations', async () => {
    const id = new ObjectId();

    await getReminderById(id.toHexString(), 123);

    expect(findOne).toHaveBeenCalledWith({ _id: id, chatId: 123 });
  });

  it('accepts ObjectId inputs for update and delete operations', async () => {
    const id = new ObjectId();

    await expect(updateReminder(id, 123, { message: 'Updated' })).resolves.toEqual(true);
    await expect(deleteReminder(id, 123)).resolves.toEqual(true);

    expect(updateOne).toHaveBeenCalledWith({ _id: id, chatId: 123 }, { $set: { message: 'Updated' } });
    expect(deleteOne).toHaveBeenCalledWith({ _id: id, chatId: 123 });
  });
});

describe('reminder check scheduling', () => {
  const insertOne = vi.fn();
  const updateOne = vi.fn();
  const id = new ObjectId();
  const at = new Date('2026-12-21T18:00:00Z');

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getMongoCollection).mockReturnValue({ insertOne, updateOne } as never);
    insertOne.mockResolvedValue({ insertedId: id });
    updateOne.mockResolvedValue({ modifiedCount: 1 });
  });

  it('should schedule a check for the due date of a new reminder', async () => {
    await createReminder({ chatId: 123, message: 'Call Dana', dueDate: at });

    expect(scheduleReminderCheck).toHaveBeenCalledExactlyOnceWith(at);
  });

  it('should schedule a check for a new due date', async () => {
    await updateReminder(id, 123, { dueDate: at });

    expect(scheduleReminderCheck).toHaveBeenCalledExactlyOnceWith(at);
  });

  it('should schedule a check for the end of a snooze', async () => {
    await updateReminderStatus(id, 123, 'snoozed', at);

    expect(scheduleReminderCheck).toHaveBeenCalledExactlyOnceWith(at);
  });

  test.each([
    { name: 'only the message changes', run: () => updateReminder(id, 123, { message: 'Updated' }) },
    { name: 'the reminder is completed', run: () => updateReminderStatus(id, 123, 'completed', at) },
  ])('should not schedule a check when $name', async ({ run }) => {
    await run();

    expect(scheduleReminderCheck).not.toHaveBeenCalled();
  });

  it('should not schedule a check when no reminder was updated', async () => {
    updateOne.mockResolvedValue({ modifiedCount: 0 });

    await updateReminder(id, 123, { dueDate: at });

    expect(scheduleReminderCheck).not.toHaveBeenCalled();
  });
});

describe('reminder send claim', () => {
  const updateOne = vi.fn();
  const id = new ObjectId();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getMongoCollection).mockReturnValue({ updateOne } as never);
    updateOne.mockResolvedValue({ modifiedCount: 1 });
  });

  it('should only claim a pending, unsent reminder that no check holds, or whose claim expired', async () => {
    updateOne.mockResolvedValue({ modifiedCount: 0 });

    await expect(claimReminderForSending(id, 123)).resolves.toEqual(false);

    expect(updateOne).toHaveBeenCalledWith(
      { _id: id, chatId: 123, status: 'pending', notifiedAt: { $exists: false }, $or: [{ sendingAt: { $exists: false } }, { sendingAt: { $lte: expect.any(Date) } }] },
      { $set: { sendingAt: expect.any(Date) } },
    );
  });

  it('should mark a reminder as sent and drop its claim', async () => {
    await markReminderNotified(id, 123);

    expect(updateOne).toHaveBeenCalledWith({ _id: id, chatId: 123 }, { $set: { notifiedAt: expect.any(Date) }, $unset: { sendingAt: '' } });
  });
});
