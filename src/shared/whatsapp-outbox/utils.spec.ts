import { describe, expect, it, test } from 'vitest';
import { isPartOfNickname, isSameNickname, phoneToChatId, pickNameMatches, pickWholeNames, toNamePattern, toRecipient } from './utils';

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

describe('isSameNickname()', () => {
  const RAN = ['רן', 'Ran'];
  const IDAN = ['עידן', 'Idan'];

  test.each([
    { case: 'Hebrew only', nickname: [['רן'], ['עידן']], expected: true },
    { case: 'English only', nickname: [['ran'], ['IDAN']], expected: true },
    { case: 'mixed languages', nickname: [['Ran'], ['עידן']], expected: true },
    { case: 'another order', nickname: [IDAN, RAN], expected: true },
    { case: 'one spelling written differently', nickname: [RAN, ['עידן', 'Eidan']], expected: true },
    { case: 'one person missing', nickname: [RAN], expected: false },
    { case: 'another person added', nickname: [RAN, IDAN, ['דנה', 'Dana']], expected: false },
    { case: 'another person instead', nickname: [RAN, ['דנה', 'Dana']], expected: false },
    { case: 'the same person twice', nickname: [RAN, RAN], expected: false },
    { case: 'part of a name', nickname: [['Randy'], IDAN], expected: false },
    { case: 'names without letters', nickname: [['!'], ['?']], expected: false },
  ])('should return $expected for $case', ({ nickname, expected }) => {
    expect(isSameNickname([RAN, IDAN], nickname)).toEqual(expected);
  });
});

describe('toNamePattern()', () => {
  test.each([
    { names: ['ג׳וק'], saved: "ג'וק", expected: true },
    { names: ["ג'וק"], saved: 'ג׳וק', expected: true },
    { names: ['רן', 'Ran'], saved: 'ran levi', expected: true },
    { names: ['.', '('], saved: 'Dana', expected: false },
  ])('should return $expected for $names in $saved', ({ names, saved, expected }) => {
    expect(new RegExp(toNamePattern(names), 'i').test(saved)).toEqual(expected);
  });
});

describe('pickWholeNames()', () => {
  it('should leave out names that only contain the text', () => {
    const contacts = ['קרן', 'Miranda', 'רן כהן', 'אורן', 'Ran Levi'].map((savedName) => ({ _id: savedName, savedName, updatedAt: new Date() }));
    expect(pickWholeNames(contacts, ['רן', 'Ran']).map(({ savedName }) => savedName)).toEqual(['רן כהן', 'Ran Levi']);
  });
});

describe('isPartOfNickname()', () => {
  test.each([
    { names: ['משה', 'Moshe'], expected: true },
    { names: ['levi'], expected: true },
    { names: ['Mo'], expected: false },
    { names: ['!'], expected: false },
    { names: ['Moshe'], _id: '1@g.us', expected: false },
  ])('should return $expected for $names in $_id', ({ names, _id = '1@s.whatsapp.net', expected }) => {
    expect(isPartOfNickname({ _id, nicknames: [[['משה לוי', 'Moshe Levi']]], updatedAt: new Date() }, names)).toEqual(expected);
  });
});

describe('pickNameMatches()', () => {
  const contacts = ['Dana Cohen', 'Dana Levi', 'Daniel', 'אמא'].map((savedName) => ({ _id: savedName, savedName, updatedAt: new Date() }));
  const match = (names: string[], from = contacts) => pickNameMatches(from, names).map(({ savedName }) => savedName);

  test.each([
    { names: ['dana'], expected: ['Dana Cohen', 'Dana Levi'] },
    { names: ['Dana Levi'], expected: ['Dana Levi'] },
    { names: ['Dan'], expected: [] },
    { names: ['mom', 'אמא'], expected: ['אמא'] },
    { names: ['', '!!'], expected: [] },
  ])('should match $names to $expected', ({ names, expected }) => {
    expect(match(names)).toEqual(expected);
  });

  it('should prefer an exact name', () => {
    expect(match(['Dana'], [...contacts, { _id: 'x', savedName: 'Dana', updatedAt: new Date() }])).toEqual(['Dana']);
  });
});
