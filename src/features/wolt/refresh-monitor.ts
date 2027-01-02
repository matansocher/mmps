import { notify } from '@services/notifier';
import { ANALYTIC_EVENT_NAMES, BOT_CONFIG, FAILED_REFRESHES_TO_NOTIFY, LIST_DROP_NOTIFY_INTERVAL_MS, LIST_DROP_RATIO_TO_NOTIFY } from './wolt.config';

type AreaState = {
  readonly failures: number;
  readonly lastCount?: number;
  readonly dropNotifiedAt?: number;
};

// tells the admin when Wolt stops answering for an area, or suddenly lists far fewer restaurants in it
export class RefreshMonitor {
  private readonly areas = new Map<string, AreaState>();

  check(centerCounts: ReadonlyMap<string, number | null>): void {
    for (const [area, count] of centerCounts) {
      const state = this.areas.get(area) ?? { failures: 0 };
      this.areas.set(area, count === null ? this.checkFailure(area, state) : this.checkDrop(area, state, count));
    }
  }

  private checkFailure(area: string, state: AreaState): AreaState {
    const failures = state.failures + 1;
    // once per outage
    if (failures === FAILED_REFRESHES_TO_NOTIFY) {
      notify(BOT_CONFIG, { action: ANALYTIC_EVENT_NAMES.REFRESH_FAILED, area, failures });
    }
    return { ...state, failures };
  }

  private checkDrop(area: string, state: AreaState, count: number): AreaState {
    const { lastCount, dropNotifiedAt = 0 } = state;
    const isDrop = lastCount !== undefined && count < lastCount * LIST_DROP_RATIO_TO_NOTIFY;
    const shouldNotify = isDrop && Date.now() - dropNotifiedAt > LIST_DROP_NOTIFY_INTERVAL_MS;
    if (shouldNotify) {
      notify(BOT_CONFIG, { action: ANALYTIC_EVENT_NAMES.RESTAURANTS_DROPPED, area, before: lastCount, now: count });
    }
    return { failures: 0, lastCount: count, dropNotifiedAt: shouldNotify ? Date.now() : state.dropNotifiedAt };
  }
}
