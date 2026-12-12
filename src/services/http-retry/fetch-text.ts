import { getErrorMessage, Logger } from '@core/utils';
import { isTransientStatus, retryTransient, TransientError } from './retry-transient';

const logger = new Logger('http-retry');

const BASE_DELAY_MS = 1500;
const MAX_ERROR_BODY_LENGTH = 300;

export type FetchTextOptions = {
  readonly label: string; // Names the request in errors and logs
  readonly timeoutMs: number; // Per attempt
  readonly headers?: Record<string, string>;
  readonly retryEmptyBody?: boolean; // For APIs that occasionally answer 200 with an empty body
};

export type FetchTextResult = {
  readonly body: string;
  readonly finalUrl: string; // After redirects
};

// GET with retries on transient failures.
export async function fetchText(url: string, { label, timeoutMs, headers, retryEmptyBody = false }: FetchTextOptions): Promise<FetchTextResult> {
  try {
    return await retryTransient(
      async () => {
        const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
        const body = await response.text();
        if (response.ok && (body || !retryEmptyBody)) {
          return { body, finalUrl: response.url };
        }
        const message = `HTTP ${response.status} - ${body.slice(0, MAX_ERROR_BODY_LENGTH) || '(empty body)'}`;
        throw response.ok || isTransientStatus(response.status) ? new TransientError(message, response.headers.get('retry-after')) : new Error(message);
      },
      { baseDelayMs: BASE_DELAY_MS, onRetry: (error, retry, delayMs) => logger.warn(`${label} failed (${getErrorMessage(error)}), retry ${retry} in ${delayMs}ms`) },
    );
  } catch (error) {
    // A plain error without `cause`: the chatbot's tool-retry middleware would otherwise see a timeout and repeat all of these attempts.
    throw new Error(`${label} failed: ${getErrorMessage(error)}`);
  }
}
