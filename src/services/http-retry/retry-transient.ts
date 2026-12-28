import axios from 'axios';
import { sleep } from '@core/utils';

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 1000;
// Waiting longer than this does not fit an interactive chatbot turn, so a longer Retry-After means giving up.
const MAX_RETRY_AFTER_MS = 5000;

const TRANSIENT_ERROR_CODES = new Set([
  'ECONNABORTED',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'EAI_AGAIN',
  'EPIPE',
  'ENOTFOUND',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ERR_NETWORK',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
]);

export type RetryTransientOptions = {
  readonly baseDelayMs?: number;
  readonly maxRetries?: number;
  readonly onRetry?: (error: unknown, retry: number, delayMs: number) => void;
};

// For failures only the caller can recognize as temporary, such as a retryable status on a fetch response.
export class TransientError extends Error {
  readonly retryAfter: string | null;

  constructor(message: string, retryAfter: string | null = null) {
    super(message);
    this.name = 'TransientError';
    this.retryAfter = retryAfter;
  }
}

export function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status !== 501);
}

export function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  if (error instanceof TransientError || error.name === 'TimeoutError') {
    return true;
  }
  if (axios.isAxiosError(error) && error.response) {
    return isTransientStatus(error.response.status);
  }
  if ('code' in error && typeof error.code === 'string' && TRANSIENT_ERROR_CODES.has(error.code)) {
    return true;
  }
  // Node's fetch throws a generic "fetch failed" TypeError with the socket error on `cause`.
  return error.cause !== error && isTransientError(error.cause);
}

function getRetryAfterMs(error: unknown): number {
  const header: unknown = error instanceof TransientError ? error.retryAfter : axios.isAxiosError(error) && error.response?.headers['retry-after'];
  if (typeof header !== 'string' || !header.trim()) {
    return 0;
  }
  const seconds = Number(header);
  const delayMs = Number.isNaN(seconds) ? Date.parse(header) - Date.now() : seconds * 1000;
  return delayMs > 0 ? delayMs : 0;
}

// Only for reads: a request that timed out may still have gone through, so a send or a create must never be wrapped in this.
export async function retryTransient<T>(fn: () => Promise<T>, { baseDelayMs = DEFAULT_BASE_DELAY_MS, maxRetries = DEFAULT_MAX_RETRIES, onRetry }: RetryTransientOptions = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const retryAfterMs = getRetryAfterMs(error);
      if (attempt >= maxRetries || !isTransientError(error) || retryAfterMs > MAX_RETRY_AFTER_MS) {
        throw error;
      }
      const delayMs = Math.max(baseDelayMs * 2 ** attempt, retryAfterMs);
      onRetry?.(error, attempt + 1, delayMs);
      await sleep(delayMs);
    }
  }
}
