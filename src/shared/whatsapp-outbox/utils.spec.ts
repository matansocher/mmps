import { describe, expect, it, test } from 'vitest';
import { phoneToChatId, toRecipient } from './utils';

describe('phoneToChatId()', () => {
  test.each([
    { phone: '050-123-4567', expected: '972501234567@s.whatsapp.net' },
    { phone: '+972 50 123 4567', expected: '972501234567@s.whatsapp.net' },
    { phone: '0014155550100', expected: '14155550100@s.whatsapp.net' },
    { phone: '123', expected: null },
    { phone: 'Dana', expected: null },
  ])('should return $expected for $phone', ({ phone, expected }) => {
    expect(phoneToChatId(phone)).toEqual(expected);
  });
});

describe('toRecipient()', () => {
  it('should prefer the saved name and include the phone', () => {
    expect(toRecipient({ _id: '972501234567@s.whatsapp.net', savedName: 'Dana', pushName: 'x' })).toEqual({
      chatId: '972501234567@s.whatsapp.net',
      name: 'Dana',
      kind: 'person',
      phone: '+972501234567',
    });
  });

  it('should keep self-chosen names on one short line', () => {
    expect(toRecipient({ _id: '1@lid', pushName: `a\nb${'c'.repeat(100)}` }).name).toEqual(`a b${'c'.repeat(57)}`);
  });
});
