import { getDateFromUserInput } from './get-date-from-user-input';

describe('getDateFromUserInput()', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    { case: 'today', text: 'היום', expected: '2026-12-31' },
    { case: 'tomorrow', text: 'מחר', expected: '2027-01-01' },
    { case: 'the day after tomorrow', text: 'מחרתיים', expected: '2027-01-02' },
    { case: 'yesterday', text: 'אתמול', expected: '2026-12-30' },
    { case: 'an explicit date', text: '2026-08-10', expected: '2026-08-10' },
    { case: 'unrecognised text', text: 'hello', expected: '2026-12-31' },
    { case: 'empty text', text: '', expected: '2026-12-31' },
  ])('should return $expected for $case', ({ text, expected }) => {
    vi.useFakeTimers({ now: new Date('2026-12-31T10:00:00.000Z') });

    expect(getDateFromUserInput(text)).toEqual(expected);
  });

  it('should resolve relative days from the Jerusalem date when it is already past midnight there', () => {
    vi.useFakeTimers({ now: new Date('2026-08-10T21:30:00.000Z') });

    expect([getDateFromUserInput('היום'), getDateFromUserInput('מחר')]).toEqual(['2026-08-11', '2026-08-12']);
  });
});
