import axios, { type AxiosResponse } from 'axios';
import { getErrorMessage, Logger } from '@core/utils';
import { retryTransient } from '@services/http-retry';

const logger = new Logger('Scores365');

const BASE_DELAY_MS = 2000;
// 365Scores normally answers in well under a second; a short per-attempt timeout leaves room to retry.
const REQUEST_TIMEOUT_MS = 10_000;

// All 365Scores calls are idempotent GETs, so transient failures are retried.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- same untyped default as axios.get
export async function scores365Get<T = any>(url: string): Promise<AxiosResponse<T>> {
  return retryTransient(() => axios.get<T>(url, { timeout: REQUEST_TIMEOUT_MS }), {
    baseDelayMs: BASE_DELAY_MS,
    onRetry: (error, retry, delayMs) => logger.warn(`Request failed (${getErrorMessage(error)}), retry ${retry} in ${delayMs}ms: ${url}`),
  });
}
