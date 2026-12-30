import { HttpError, type Transformer } from 'grammy';
import { sleep } from '@core/utils';

const MAX_RETRIES = 2;
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 4000;
// The pollers (bot.start / runner) already back off on their own getUpdates failures.
// A draft is outdated by the next one, so waiting to send it again only delays the real message.
const SKIPPED_METHODS = new Set(['getUpdates', 'sendRichMessageDraft']);

function getRetryDelayMs(attempt: number, retryAfterSeconds?: number): number {
  if (retryAfterSeconds) {
    return retryAfterSeconds * 1000;
  }
  return Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);
}

// Retries every Telegram API call on transient failures: transport hiccups (grammY HttpError) and
// server-side 429/5xx responses. Permanent errors (blocked bot, bad request) are returned untouched.
export const retryTransientErrors: Transformer = async (prev, method, payload, signal) => {
  for (let attempt = 0; ; attempt++) {
    const canRetry = attempt < MAX_RETRIES && !SKIPPED_METHODS.has(method) && !signal?.aborted;
    try {
      const response = await prev(method, payload, signal);
      if (response.ok === true) {
        return response;
      }
      if (!canRetry || (response.error_code !== 429 && response.error_code < 500)) {
        return response;
      }
      await sleep(getRetryDelayMs(attempt, response.parameters?.retry_after));
    } catch (err) {
      if (!canRetry || !(err instanceof HttpError)) {
        throw err;
      }
      await sleep(getRetryDelayMs(attempt));
    }
  }
};
