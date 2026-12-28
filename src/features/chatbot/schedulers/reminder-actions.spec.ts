import { buildReminderKeyboard, describeSnoozeOption, resolveSnoozeUntil } from './reminder-actions';

describe('buildReminderKeyboard()', () => {
  it('should show the three short snoozes in the first row', () => {
    const rows = buildReminderKeyboard('abc').inline_keyboard.map((row) => row.map((button) => button.text));
    expect(rows).toEqual([['😴 15 דקות', '😴 שעה', '😴 3 שעות'], ['🌅 מחר בבוקר'], ['✅ בוצע']]);
  });
});

describe('snooze options', () => {
  test.each([
    { option: '15m' as const, until: '2026-12-28T11:15:00.000Z', label: 'ב-15 דקות' },
    { option: '1h' as const, until: '2026-12-28T12:00:00.000Z', label: 'בשעה' },
    { option: '3h' as const, until: '2026-12-28T14:00:00.000Z', label: 'ב-3 שעות' },
    { option: 'morning' as const, until: '2026-12-29T07:00:00.000Z', label: 'למחר בבוקר' },
  ])('should resolve and describe $option', ({ option, until, label }) => {
    expect(resolveSnoozeUntil(option, new Date('2026-12-28T11:00:00.000Z')).toISOString()).toEqual(until);
    expect(describeSnoozeOption(option)).toEqual(label);
  });
});
