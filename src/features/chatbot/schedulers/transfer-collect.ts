import { MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { getLiveRumours } from '@services/transfer-tracker';
import type { TransferRumour } from '@services/transfer-tracker';
import { getLastSeenAt, getSentRumourKeys, isNotableRumour, setLastSeenAt, upsertPendingRumours } from '@shared/transfer-tracker';
import type { CreatePendingRumourData } from '@shared/transfer-tracker';

const logger = new Logger('chatbot:scheduler:transfer-collect');

// The first run, or one after a long break, starts here instead of flooding the digest with weeks of old rumours.
const MAX_LOOKBACK_MS = 24 * 60 * 60 * 1000;

function getSince(lastSeenAt: Date | null): Date {
  const earliest = new Date(Date.now() - MAX_LOOKBACK_MS);
  return lastSeenAt && lastSeenAt > earliest ? lastSeenAt : earliest;
}

function toPendingRumour(rumour: TransferRumour): CreatePendingRumourData {
  return {
    chatId: MY_USER_ID,
    rumourId: rumour.id,
    reportedAt: new Date(rumour.reportedAt),
    summary: rumour.summary,
    status: rumour.status,
    probability: rumour.probability,
    playerName: rumour.playerName,
    playerPosition: rumour.playerPosition,
    marketValueEur: rumour.marketValueEur,
    feeLabel: rumour.feeLabel,
    fromClub: rumour.fromClub?.name ?? null,
    toClub: rumour.toClub?.name ?? null,
    sourceName: rumour.primarySource?.name ?? null,
    sourceUrl: rumour.sourceUrl,
  };
}

// Silently collects newly-reported top-5 rumours for notable players into the
// PendingRumour collection; the evening digest scheduler sends them at 21:00.
export async function transferCollect(): Promise<void> {
  try {
    const since = getSince(await getLastSeenAt());
    const rumours = await getLiveRumours({ sinceIso: since.toISOString() });
    if (!rumours.length) {
      return;
    }

    // A live rumour keeps being re-reported after it is settled; drop the stages we have
    // already finished announcing so a done deal doesn't come back every evening.
    const alreadySent = await getSentRumourKeys(MY_USER_ID);
    const notable = rumours.filter((rumour) => isNotableRumour(rumour) && !alreadySent.has(`${rumour.id}:${rumour.status}`));
    // Persist pending rumours before advancing the cursor — a crash in between re-collects
    // instead of losing rumours (upsertPendingRumours keeps one document per rumour).
    await upsertPendingRumours(notable.map(toPendingRumour));

    const newestAt = new Date(Math.max(...rumours.map(({ reportedAt }) => new Date(reportedAt).getTime())));
    await setLastSeenAt(newestAt);

    if (notable.length > 0) {
      logger.log(`Collected ${notable.length} notable transfer rumours (of ${rumours.length} new)`);
    }
  } catch (err) {
    logger.error(`Failed to collect transfer rumours: ${getErrorMessage(err)}`);
  }
}
