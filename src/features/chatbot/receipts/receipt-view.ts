import type { InlineKeyboard } from 'grammy';
import { formatHebrewDateTime } from '@core/utils';
import { buildInlineKeyboard } from '@services/telegram';
import type { ToolResult } from '../types';

export const RECEIPT_CALLBACK_PREFIX = 'receipt:';

const RECEIPT_CALLBACK_REGEX = /^receipt:(undo|later|edit):(reminder|event):(.+)$/;

export type ReceiptKind = 'reminder' | 'event';
export type ReceiptAction = 'undo' | 'later' | 'edit';

export type Receipt = {
  readonly kind: ReceiptKind;
  readonly id: string;
  readonly title: string;
  readonly start: string; // ISO date and time, or YYYY-MM-DD for an all-day event
};

export type ReceiptCallback = Pick<Receipt, 'kind' | 'id'> & { readonly action: ReceiptAction };

const ICONS: Readonly<Record<ReceiptKind, string>> = { reminder: '⏰', event: '📅' };

const isAllDay = ({ start }: Pick<Receipt, 'start'>): boolean => !start.includes('T');

function formatStart(receipt: Receipt): string {
  if (!isAllDay(receipt)) return formatHebrewDateTime(new Date(receipt.start));
  return `${receipt.start.split('-').reverse().join('/')}, כל היום`;
}

export function parseReceiptCallbackData(data: string): ReceiptCallback | null {
  const match = RECEIPT_CALLBACK_REGEX.exec(data);
  return match && { action: match[1] as ReceiptAction, kind: match[2] as ReceiptKind, id: match[3] };
}

export function buildReceiptText(receipt: Receipt): string {
  return `${ICONS[receipt.kind]} ${receipt.title}\n${formatStart(receipt)}`;
}

export function buildReceiptKeyboard(receipt: Receipt): InlineKeyboard {
  const toData = (action: ReceiptAction) => `${RECEIPT_CALLBACK_PREFIX}${action}:${receipt.kind}:${receipt.id}`;
  return buildInlineKeyboard(
    [{ text: '↩️ ביטול', data: toData('undo') }, ...(isAllDay(receipt) ? [] : [{ text: '🕐 שעה מאוחר יותר', data: toData('later') }]), { text: '✏️ עריכה', data: toData('edit') }],
    3,
  );
}

function toReceipt({ toolName, data }: ToolResult): Receipt | null {
  if (toolName === 'smart_reminders' && data?.success && data.reminderId && data.reminder) {
    return { kind: 'reminder', id: data.reminderId, title: data.reminder.message, start: data.reminder.dueDate };
  }
  // Only a created event comes with a link; an updated one doesn't.
  if (toolName === 'calendar' && data?.link && data.event?.id && data.event.start) {
    return { kind: 'event', id: data.event.id, title: data.event.title, start: data.event.start };
  }
  return null;
}

export function buildReceipts(toolResults: readonly ToolResult[]): Receipt[] {
  return toolResults.map(toReceipt).filter((receipt): receipt is Receipt => receipt !== null);
}
