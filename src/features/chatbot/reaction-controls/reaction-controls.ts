import type { ReactionTypeEmoji } from 'grammy/types';
import { MY_USER_ID } from '@core/config';
import { formatHebrewDateTime } from '@core/utils';
import { createReminder } from '@shared/reminders';
import { resolveSnoozeUntil } from '../schedulers/reminder-actions';
import { withReplyContext } from '../utils';
import { stripMarkdown } from '../whatsapp/nudge';

const MAX_REMINDER_CHARS = 500;

const SAME_LANGUAGE = 'Answer in the language of the quoted message.';

// Reactions that ask the agent for something.
const REACTION_REQUESTS = {
  '🤯': `Explain this again in simpler, shorter words. ${SAME_LANGUAGE}`,
  '👎': `This answer didn't help. Try again with a different approach. Don't repeat anything that was already sent, saved, changed or deleted. ${SAME_LANGUAGE}`,
  '✍': `Save the lasting facts from this to your long-term memory. If there is nothing worth keeping, say so. ${SAME_LANGUAGE}`,
} as const satisfies Partial<Record<ReactionTypeEmoji['emoji'], string>>;

export const REMIND_TOMORROW_REACTION = '😴';

type RequestReaction = keyof typeof REACTION_REQUESTS;
export type ControlReaction = RequestReaction | typeof REMIND_TOMORROW_REACTION;

export const CONTROL_REACTIONS: readonly ControlReaction[] = ['🤯', '👎', '✍', REMIND_TOMORROW_REACTION];

export function buildReactionPrompt(reaction: RequestReaction, replyText: string): string {
  return withReplyContext(REACTION_REQUESTS[reaction], replyText);
}

// Returns the confirmation to show.
export async function remindTomorrow(replyText: string): Promise<string> {
  const dueDate = resolveSnoozeUntil('morning');
  const text = stripMarkdown(replyText).trim();
  const message = text.length > MAX_REMINDER_CHARS ? `${text.slice(0, MAX_REMINDER_CHARS)}…` : text;
  await createReminder({ chatId: MY_USER_ID, message, dueDate });
  return `😴 אחזיר את זה ב${formatHebrewDateTime(dueDate)}`;
}
