import { notify } from '@services/notifier';
import { RefreshMonitor } from './refresh-monitor';

vi.mock('@services/notifier', () => ({ notify: vi.fn() }));

describe('RefreshMonitor', () => {
  const PT = ['petah-tikva'];

  beforeEach(() => {
    vi.mocked(notify).mockReset();
  });

  test.each([
    { case: 'two failures', refreshes: [PT, PT, []], expected: [] },
    { case: 'a long outage, once', refreshes: [PT, PT, PT, PT, PT], expected: ['petah-tikva'] },
    { case: 'a second outage', refreshes: [PT, PT, PT, [], PT, PT, PT], expected: ['petah-tikva', 'petah-tikva'] },
    { case: 'each area on its own', refreshes: [PT, [...PT, 'hasharon'], [...PT, 'hasharon'], ['hasharon']], expected: ['petah-tikva', 'hasharon'] },
  ])('should handle $case', ({ refreshes, expected }) => {
    const monitor = new RefreshMonitor();

    refreshes.forEach((failedAreas) => monitor.check(failedAreas));

    expect(vi.mocked(notify).mock.calls.map(([, { area }]) => area)).toEqual(expected);
  });
});
