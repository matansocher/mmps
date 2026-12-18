import { buildSmsHash, isOneTimeCode } from './sms-filter';

describe('isOneTimeCode()', () => {
  test.each([
    { body: 'Your verification code is 482913', expected: true },
    { body: 'קוד האימות שלך: 1234', expected: true },
    { body: 'G-583920 is your Google verification code.', expected: true },
    { body: 'Your OTP for login is 99887766', expected: true },
    { body: 'הסיסמה החד פעמית שלך היא 55123', expected: true },
    { body: 'Your package 12345678 is waiting at the locker until Thursday', expected: false },
    { body: 'Use code SALE20 for 20% off', expected: false },
    { body: 'Your appointment is tomorrow at 10:30', expected: false },
  ])('should return $expected for "$body"', ({ body, expected }) => {
    expect(isOneTimeCode(body)).toEqual(expected);
  });
});

describe('buildSmsHash()', () => {
  const receivedAt = new Date('2026-12-18T10:00:10Z');

  it('should match the same SMS retried within the same minute', () => {
    expect(buildSmsHash('Cheetah', 'Package arrived', receivedAt)).toEqual(buildSmsHash(' Cheetah ', 'Package arrived ', new Date('2026-12-18T10:00:50Z')));
  });

  test.each([
    { case: 'a different sender', args: ['Other', 'Package arrived', receivedAt] as const },
    { case: 'a different body', args: ['Cheetah', 'Package delivered', receivedAt] as const },
    { case: 'a later minute', args: ['Cheetah', 'Package arrived', new Date('2026-12-18T10:01:10Z')] as const },
  ])('should differ for $case', ({ args }) => {
    expect(buildSmsHash(...args)).not.toEqual(buildSmsHash('Cheetah', 'Package arrived', receivedAt));
  });
});
