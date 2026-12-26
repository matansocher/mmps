import { InlineKeyboard } from 'grammy';
import type { ObjectId } from 'mongodb';
import { EMAIL_CLEANUP_CALLBACK_PREFIX } from './constants';
import type { SuspectedEmail } from './types';

// With these limits a full proposal fits in one Telegram message, so no email is ever deleted without being listed.
export const MAX_EMAILS_PER_PROPOSAL = 20;
const MAX_FROM_CHARS = 60;
const MAX_SUBJECT_CHARS = 100;

function truncate(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

export function formatEmailCount(count: number): string {
  return count === 1 ? 'מייל אחד' : `${count} מיילים`;
}

export function buildProposalText(header: string, emails: ReadonlyArray<SuspectedEmail>): string {
  const lines = emails.map(({ from, subject, confidence }) => `• ${truncate(from, MAX_FROM_CHARS)} — ${truncate(subject, MAX_SUBJECT_CHARS)} (${Math.round(confidence * 100)}% confidence)`);
  return [header, '', ...lines].join('\n');
}

export function buildProposalOptions(id: ObjectId, count: number) {
  const proposalId = id.toHexString();
  return {
    reply_markup: new InlineKeyboard()
      .text(`🗑 למחוק ${formatEmailCount(count)}`, `${EMAIL_CLEANUP_CALLBACK_PREFIX}delete:${proposalId}`)
      .text('👌 להשאיר', `${EMAIL_CLEANUP_CALLBACK_PREFIX}keep:${proposalId}`),
    link_preview_options: { is_disabled: true },
  };
}
