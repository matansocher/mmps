import type { Context } from 'grammy';
import { ObjectId } from 'mongodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReminder } from '@shared/reminders';
import { claimWhatsAppNudge, getOpenWhatsAppNudge, releaseWhatsAppNudge, setWhatsAppSuggestions, type WhatsAppNudge } from '@shared/whatsapp-outbox';
import { getNudgeTimes, handleNudgeCallback, nudgeKeyboard } from './nudge';

vi.mock('@core/config', async (original) => ({ ...(await original<typeof import('@core/config')>()), MY_USER_ID: 7 }));
vi.mock('@shared/reminders', () => ({ createReminder: vi.fn() }));
vi.mock('@shared/whatsapp-outbox', async () => ({
  ...(await vi.importActual<typeof import('@shared/whatsapp-outbox/utils')>('@shared/whatsapp-outbox/utils')),
  claimWhatsAppNudge: vi.fn(),
  createWhatsAppNudge: vi.fn(),
  getOpenWhatsAppNudge: vi.fn(),
  releaseWhatsAppNudge: vi.fn(),
  setWhatsAppSuggestions: vi.fn(),
}));

const at = (time: string) => new Date(`2026-12-14T${time}:00+02:00`);
const recipient = { chatId: '972501234567@s.whatsapp.net', name: 'Dana_B', kind: 'person' as const, phone: '+972501234567' };
const nudge: WhatsAppNudge = { _id: new ObjectId(), recipient, about: 'ארוחה ביום שישי', handled: false, expiresAt: at('23:00') };
const id = nudge._id.toHexString();

function tap(action: string, userId = 7) {
  const ctx = {
    from: { id: userId },
    chat: { id: userId },
    callbackQuery: { data: `wn:${action}:${id}`, message: { text: 'original' } },
    answerCallbackQuery: vi.fn().mockResolvedValue(true),
    editMessageText: vi.fn(),
    editMessageReplyMarkup: vi.fn().mockResolvedValue(true),
    reply: vi.fn(),
  };
  return { ctx, done: handleNudgeCallback(ctx as unknown as Context) };
}

describe('getNudgeTimes()', () => {
  it.each([
    { name: 'during the day', now: at('12:00'), deadline: undefined, expected: ['hour', 'evening', 'tomorrow'] },
    { name: 'after midnight', now: at('00:05'), deadline: undefined, expected: ['hour', 'today', 'evening', 'tomorrow'] },
    { name: 'late in the evening', now: at('21:00'), deadline: undefined, expected: ['hour', 'tomorrow'] },
    { name: 'before an evening event', now: at('08:00'), deadline: at('18:30'), expected: ['hour', 'before', 'today'] },
    { name: 'right before an event', now: at('08:00'), deadline: at('08:30'), expected: [] },
  ])('should offer only useful times $name', ({ now, deadline, expected }) => {
    expect(getNudgeTimes(now, deadline).map(({ action }) => action)).toEqual(expected);
  });
});

describe('nudge buttons', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(at('12:00'));
    vi.mocked(getOpenWhatsAppNudge).mockResolvedValue(nudge);
    vi.mocked(claimWhatsAppNudge).mockResolvedValue(true);
  });
  afterEach(() => vi.useRealTimers());

  it('should link to the chat of a person, but not of a group', () => {
    expect(JSON.stringify(nudgeKeyboard(nudge))).toContain('https://wa.me/972501234567');
    expect(JSON.stringify(nudgeKeyboard({ ...nudge, recipient: { chatId: '1@g.us', name: 'Family', kind: 'group' } }))).not.toContain('wa.me');
  });

  it('should create a reminder for the chosen time, safe to send as Markdown', async () => {
    const { ctx, done } = tap('evening');
    await done;
    expect(createReminder).toHaveBeenCalledExactlyOnceWith({ chatId: 7, message: 'Write to Dana B · ארוחה ביום שישי', dueDate: at('19:00'), recipient });
    expect(ctx.editMessageText.mock.calls[0][0]).toEqual("original\n\n⏰ I'll remind you on Mon 14 Dec, 19:00");
  });

  it('should create one reminder on a double tap', async () => {
    vi.mocked(claimWhatsAppNudge).mockResolvedValueOnce(true).mockResolvedValue(false);
    await tap('hour').done;
    await tap('hour').done;
    expect(createReminder).toHaveBeenCalledOnce();
  });

  it('should allow another try when the reminder could not be saved', async () => {
    vi.mocked(createReminder).mockRejectedValue(new Error('down'));
    const { ctx, done } = tap('hour');
    await done;
    expect(releaseWhatsAppNudge).toHaveBeenCalledWith(nudge._id);
    expect(ctx.editMessageText).not.toHaveBeenCalled();
  });

  it('should refresh the buttons when the time has passed', async () => {
    vi.setSystemTime(at('20:00'));
    const { ctx, done } = tap('evening');
    await done;
    expect(createReminder).not.toHaveBeenCalled();
    expect(JSON.stringify(ctx.editMessageReplyMarkup.mock.calls[0])).not.toContain('wn:evening');
  });

  it('should show the options of one recipient', async () => {
    const { ctx, done } = tap('show');
    await done;
    expect(ctx.reply.mock.calls[0][0]).toEqual('💬 Dana_B · ארוחה ביום שישי');
    expect(claimWhatsAppNudge).not.toHaveBeenCalled();
  });

  it('should turn suggestions off for the contact', async () => {
    await tap('mute').done;
    expect(setWhatsAppSuggestions).toHaveBeenCalledWith(recipient.chatId, false);
    expect(createReminder).not.toHaveBeenCalled();
  });

  it('should ignore other users', async () => {
    await tap('hour', 8).done;
    expect(getOpenWhatsAppNudge).not.toHaveBeenCalled();
  });
});
