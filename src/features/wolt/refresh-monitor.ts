import { notify } from '@services/notifier';
import { ANALYTIC_EVENT_NAMES, BOT_CONFIG, FAILED_REFRESHES_TO_NOTIFY } from './wolt.config';

// tells the admin when Wolt stops answering for an area. The size of a list is not watched, as it changes a lot during a normal day
export class RefreshMonitor {
  private failures = new Map<string, number>();

  check(failedAreas: readonly string[]): void {
    // areas that didn't fail this time start over
    this.failures = new Map(failedAreas.map((area) => [area, (this.failures.get(area) ?? 0) + 1]));
    for (const [area, failures] of this.failures) {
      // once per outage
      if (failures === FAILED_REFRESHES_TO_NOTIFY) {
        notify(BOT_CONFIG, { action: ANALYTIC_EVENT_NAMES.REFRESH_FAILED, area, failures });
      }
    }
  }
}
