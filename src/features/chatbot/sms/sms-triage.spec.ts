import { type SmsTriageResult, toSmsTriage } from './sms-triage';

vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));

// 2026-12-18 12:00 in Asia/Jerusalem (UTC+2).
const NOW = new Date('2026-12-18T10:00:00Z');
const IN_ONE_HOUR = new Date('2026-12-18T11:00:00Z');
const THRESHOLD = 0.75;

function result(overrides: Partial<SmsTriageResult>): SmsTriageResult {
  return { spamProbability: 0.05, category: 'actionable', summary: ' Package waiting at the locker ', reminder: { text: ' Pick up the package ', dueAt: '2026-12-18T18:00' }, ...overrides };
}

describe('toSmsTriage()', () => {
  it('should suggest a reminder at the local time the model chose', () => {
    expect(toSmsTriage(result({}), THRESHOLD, NOW)).toEqual({
      category: 'actionable',
      spamProbability: 0.05,
      summary: 'Package waiting at the locker',
      suggestion: { text: 'Pick up the package', dueDate: new Date('2026-12-18T16:00:00Z') },
    });
  });

  test.each([
    { case: 'no time', dueAt: null },
    { case: 'a malformed time', dueAt: 'tomorrow evening' },
    { case: 'a time in the past', dueAt: '2026-12-18T09:00' },
  ])('should remind in one hour when the model gave $case', ({ dueAt }) => {
    expect(toSmsTriage(result({ reminder: { text: 'Pick up the package', dueAt } }), THRESHOLD, NOW).suggestion?.dueDate).toEqual(IN_ONE_HOUR);
  });

  test.each<{ case: string; overrides: Partial<SmsTriageResult> }>([
    { case: 'spam', overrides: { category: 'spam' } },
    { case: 'an advertisement', overrides: { category: 'advertisement' } },
    { case: 'an actionable SMS above the spam threshold', overrides: { spamProbability: 0.9 } },
    { case: 'an info SMS', overrides: { category: 'info' } },
    { case: 'an actionable SMS without a reminder', overrides: { reminder: null } },
    { case: 'an actionable SMS with an empty reminder', overrides: { reminder: { text: '  ', dueAt: null } } },
  ])('should suggest nothing for $case', ({ overrides }) => {
    expect(toSmsTriage(result(overrides), THRESHOLD, NOW).suggestion).toEqual(null);
  });
});
