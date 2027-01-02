import { notify } from '@services/notifier';
import { RefreshMonitor } from './refresh-monitor';
import { LIST_DROP_NOTIFY_INTERVAL_MS } from './wolt.config';

vi.mock('@services/notifier', () => ({ notify: vi.fn() }));

describe('RefreshMonitor', () => {
  let monitor: RefreshMonitor;
  const check = (...counts: (number | null)[]) => counts.forEach((count) => monitor.check(new Map([['petah-tikva', count]])));
  const getActions = () => vi.mocked(notify).mock.calls.map(([, { action }]) => action);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(notify).mockReset();
    monitor = new RefreshMonitor();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    { case: 'two failures', counts: [188, null, null, 188], expected: [] },
    { case: 'a long outage, once', counts: [188, null, null, null, null, null], expected: ['REFRESH_FAILED'] },
    { case: 'a second outage', counts: [null, null, null, 188, null, null, null], expected: ['REFRESH_FAILED', 'REFRESH_FAILED'] },
    { case: 'a small drop', counts: [188, 150], expected: [] },
    { case: 'a sudden drop', counts: [188, 59], expected: ['RESTAURANTS_DROPPED'] },
    { case: 'a drop that stays', counts: [188, 59, 59, 59], expected: ['RESTAURANTS_DROPPED'] },
    { case: 'a list that keeps flipping, once', counts: [188, 59, 188, 59], expected: ['RESTAURANTS_DROPPED'] },
  ])('should handle $case', ({ counts, expected }) => {
    check(...counts);

    expect(getActions()).toEqual(expected);
  });

  it('should report another drop after the interval', () => {
    check(188, 59, 188);
    vi.advanceTimersByTime(LIST_DROP_NOTIFY_INTERVAL_MS + 1);
    check(59);

    expect(getActions()).toEqual(['RESTAURANTS_DROPPED', 'RESTAURANTS_DROPPED']);
  });
});
