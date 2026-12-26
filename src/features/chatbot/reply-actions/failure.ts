import type { InlineKeyboard } from 'grammy';
import { buildInlineKeyboard } from '@services/telegram';
import { savePrompts } from './saved-prompts.repository';
import type { FailureReason } from './types';

export const RETRY_CALLBACK_PREFIX = 'retry:';
export const RETRY_LATER_MINUTES = 10;

const RETRY_CALLBACK_REGEX = /^retry:(now|later):([a-f0-9]{24})$/;

const FAILURE_TEXTS: Readonly<Record<FailureReason, string>> = {
  timeout: '⏱️ זה לקח יותר מדי זמן, אז עצרתי באמצע.',
  unreadable_file: '📄 לא הצלחתי לקרוא את הקובץ. אפשר לשלוח אותו שוב, או לנסות פורמט אחר.',
  unknown: '😵 משהו השתבש ולא הצלחתי לסיים את התשובה.',
};

const MAY_HAVE_CHANGED_NOTE = 'ייתכן שחלק מהפעולות כבר בוצעו, אז כדאי לבדוק לפני שמנסים שוב.';

// Keeps the original message, so the log still says what broke.
export class UnreadableFileError extends Error {}

export type RetryCallback = {
  readonly when: 'now' | 'later';
  readonly id: string;
};

export function parseRetryCallbackData(data: string): RetryCallback | null {
  const match = RETRY_CALLBACK_REGEX.exec(data);
  return match && { when: match[1] === 'now' ? 'now' : 'later', id: match[2] };
}

export function describeFailure(reason: FailureReason, mayHaveChanged = false): string {
  return mayHaveChanged ? `${FAILURE_TEXTS[reason]}\n${MAY_HAVE_CHANGED_NOTE}` : FAILURE_TEXTS[reason];
}

export function getFailureReason(err: unknown): FailureReason {
  if (err instanceof UnreadableFileError) return 'unreadable_file';
  // The turn's deadline surfaces as an abort or a timeout, depending on which call it interrupts.
  return err instanceof Error && /abort|timeout|timed out/i.test(`${err.name} ${err.message}`) ? 'timeout' : 'unknown';
}

export async function buildRetryKeyboard(chatId: number, prompt: string): Promise<InlineKeyboard> {
  const id = await savePrompts(chatId, [prompt]);
  return buildInlineKeyboard(
    [
      { text: '🔁 לנסות שוב', data: `${RETRY_CALLBACK_PREFIX}now:${id}` },
      { text: `⏰ בעוד ${RETRY_LATER_MINUTES} דקות`, data: `${RETRY_CALLBACK_PREFIX}later:${id}` },
    ],
    2,
  );
}
