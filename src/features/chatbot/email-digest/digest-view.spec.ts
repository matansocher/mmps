import { ObjectId } from 'mongodb';
import { buildDigestScreen, getDueDate, getSenderName, MAX_ITEMS_PER_DIGEST } from './digest-view';
import type { DigestItem, EmailDigest } from './types';

const NOW = new Date('2026-05-10T09:00:00Z');
const _id = new ObjectId('0123456789abcdef01234567');
const item: DigestItem = {
  emailId: 'a',
  threadId: 't1',
  from: 'Dana <dana@example.com>',
  subject: 'Dinner',
  summary: 'Dinner on Tuesday',
  event: { title: 'Dinner', date: '2026-05-12', startTime: '20:00', endDate: null, endTime: null, location: 'Taizu', description: null },
  reminder: { text: 'Bring wine', dueAt: '2026-05-12T10:00' },
  needsReply: true,
};

const build = (digest: Partial<EmailDigest>) => buildDigestScreen({ _id, items: [item], createdAt: NOW, ...digest }, NOW);
const buttons = (screen: ReturnType<typeof build>) => screen.options.reply_markup.inline_keyboard.map((row) => row.map(({ text }) => text)).filter((row) => row.length);

describe('buildDigestScreen()', () => {
  it('should show every suggestion with its button', () => {
    const screen = build({});

    expect(screen.text).toEqual(
      [
        '📬 סיכום מיילים · יום ראשון, 10 במאי, 12:00',
        '',
        '1. Dana <dana@example.com> — Dinner',
        'Dinner on Tuesday',
        '📅 Dinner · יום שלישי, 12 במאי 2026 · 20:00 · 📍 Taizu',
        '⏰ Bring wine · יום שלישי, 12 במאי, 10:00',
        '↩️ מחכה לתשובה שלך',
      ].join('\n'),
    );
    expect(buttons(screen)).toEqual([['📅 להוסיף 1', '⏰ להזכיר 1', '↩️ להשיב אחר כך 1', '✉️ לפתוח 1']]);
  });

  it('should mark used actions as done and remove their buttons', () => {
    const screen = build({ claimed: { event0: true } });

    expect(screen.text).toContain('✅ Dinner · יום שלישי');
    expect(buttons(screen)).toEqual([['⏰ להזכיר 1', '↩️ להשיב אחר כך 1', '✉️ לפתוח 1']]);
  });

  it('should show recaps without buttons', () => {
    const { emailId, threadId, from, subject, summary } = item;
    expect(buttons(build({ items: [{ emailId, threadId, from, subject, summary }] }))).toEqual([]);
  });

  it('should fit a full digest in one Telegram message with valid callback data', () => {
    const long = 'x'.repeat(500);
    const event = { title: long, date: '2026-05-12', startTime: '20:00', endDate: '2026-05-13', endTime: '21:00', location: long, description: null };
    const full: DigestItem = { ...item, from: long, subject: long, summary: long, event, reminder: { text: long, dueAt: '2026-05-12T10:00' } };
    const screen = build({ items: Array.from({ length: MAX_ITEMS_PER_DIGEST }, () => full) });

    expect(screen.text.length).toBeLessThanOrEqual(4096);
    for (const button of screen.options.reply_markup.inline_keyboard.flat()) if ('callback_data' in button) expect(button.callback_data.length).toBeLessThanOrEqual(64);
  });
});

describe('getDueDate()', () => {
  test.each([
    { dueAt: '2026-05-12T10:00', expected: new Date('2026-05-12T07:00:00Z') },
    { dueAt: '2026-05-10T11:00', expected: null },
    { dueAt: 'tomorrow', expected: null },
    { dueAt: null, expected: null },
  ])('should return $expected for $dueAt', ({ dueAt, expected }) => {
    expect(getDueDate({ text: 'Pay', dueAt }, NOW)).toEqual(expected);
  });
});

describe('getSenderName()', () => {
  test.each([
    { from: '"Levi, Dana" <dana@example.com>', expected: 'Levi, Dana' },
    { from: 'dana@example.com', expected: 'dana@example.com' },
    { from: '<dana@example.com>', expected: '<dana@example.com>' },
  ])('should return $expected', ({ from, expected }) => {
    expect(getSenderName(from)).toEqual(expected);
  });
});
