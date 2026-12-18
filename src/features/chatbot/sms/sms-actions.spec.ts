import { buildSmsCallbackData, buildSmsSuggestionText, parseSmsCallbackData } from './sms-actions';

vi.mock('@shared/reminders', () => ({ createReminder: vi.fn() }));
vi.mock('./sms.repository', () => ({ claimSms: vi.fn(), resolveSms: vi.fn() }));

const SMS_ID = '0123456789abcdef01234567';

describe('parseSmsCallbackData()', () => {
  test.each(['remind', 'dismiss'] as const)('should round-trip the %s action', (action) => {
    expect(parseSmsCallbackData(buildSmsCallbackData(action, SMS_ID))).toEqual({ action, smsId: SMS_ID });
  });

  test.each([`sms:delete:${SMS_ID}`, 'sms:remind:not-an-id', `emailevent:add:${SMS_ID}`, ''])('should reject "%s"', (data) => {
    expect(parseSmsCallbackData(data)).toEqual(null);
  });
});

describe('buildSmsSuggestionText()', () => {
  it('should show the sender, summary, reminder and local time', () => {
    const text = buildSmsSuggestionText('Cheetah', 'Package waiting at the locker', { text: 'Pick up the package', dueDate: new Date('2026-12-18T16:00:00Z') });

    expect(text).toEqual(['📱 SMS from Cheetah', 'Package waiting at the locker', '', '⏰ Remind you: Pick up the package', '🗓 Fri, 18 Dec 18:00'].join('\n'));
  });
});
