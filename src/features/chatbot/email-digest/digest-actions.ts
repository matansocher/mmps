import type { Context } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { createEvent } from '@services/google-calendar';
import { createReminder } from '@shared/reminders';
import { buildCalendarEvent } from '../email-events';
import { getNudgeTimes, stripMarkdown } from '../whatsapp/nudge';
import { buildDigestScreen, buildTimeKeyboard, claimKey, formatDue, getDueDate, getEmailUrl, getSenderName } from './digest-view';
import { claimDigestAction, getEmailDigest, releaseDigestAction } from './digest.repository';
import type { DigestAction, DigestItem, EmailDigest } from './types';

const logger = new Logger('chatbot:email-digest');

const CALLBACK_REGEX = /^emaildigest:(event|reminder|reply):([a-f0-9]{24}):(\d+)(?::(hour|today|evening|tomorrow))?$/;

const isDigestAction = (value: string): value is DigestAction => ['event', 'reminder', 'reply'].includes(value);

function getReminderText(action: DigestAction, { from, subject, reminder }: DigestItem): string | undefined {
  if (action === 'reply') return `Reply to ${getSenderName(from)} · ${subject}`;
  return reminder?.text;
}

// Claims the action, runs it, and shows it as done in the digest. The claim is released if it fails, so it can be tried again.
async function runOnce(ctx: Context, { _id }: EmailDigest, action: DigestAction, index: number, run: () => Promise<unknown>): Promise<boolean> {
  const key = claimKey(action, index);
  const digest = await claimDigestAction(_id, key);
  if (!digest) {
    await ctx.answerCallbackQuery({ text: 'Already handled.' });
    return false;
  }
  try {
    await run();
  } catch (err) {
    logger.error(`Failed to run the ${action} action of an email digest: ${getErrorMessage(err)}`);
    await releaseDigestAction(_id, key);
    await ctx.answerCallbackQuery({ text: 'Something went wrong. Please try again.', show_alert: true });
    return false;
  }
  if (digest.messageId) {
    const { text, options } = buildDigestScreen(digest);
    await ctx.api.editMessageText(MY_USER_ID, digest.messageId, text, options).catch((err) => logger.warn(`Failed to refresh the email digest: ${getErrorMessage(err)}`));
  }
  return true;
}

export async function handleEmailDigestCallback(ctx: Context): Promise<void> {
  const match = CALLBACK_REGEX.exec(ctx.callbackQuery?.data ?? '');
  if (!match || !isDigestAction(match[1]) || ctx.from?.id !== MY_USER_ID) {
    await ctx.answerCallbackQuery();
    return;
  }
  const [, action, digestId, rawIndex, timeAction] = match;
  const index = Number(rawIndex);
  const digest = await getEmailDigest(digestId);
  const item = digest?.items[index];
  if (!digest || !item) {
    await ctx.answerCallbackQuery({ text: 'This digest has expired.' });
    return;
  }

  if (action === 'event') {
    const { event } = item;
    if (event && (await runOnce(ctx, digest, action, index, () => createEvent(buildCalendarEvent(event))))) await ctx.answerCallbackQuery({ text: 'Added to calendar' });
    return;
  }

  const reminderText = getReminderText(action, item);
  if (!reminderText) {
    await ctx.answerCallbackQuery();
    return;
  }
  if (digest.claimed?.[claimKey(action, index)]) {
    await ctx.answerCallbackQuery({ text: 'A reminder was already set.' });
    return;
  }

  const now = new Date();
  const suggestedDate = action === 'reminder' && item.reminder ? getDueDate(item.reminder, now) : null;
  const dueDate = timeAction ? getNudgeTimes(now).find((time) => time.action === timeAction)?.date : suggestedDate;
  if (!dueDate) {
    const reply_markup = buildTimeKeyboard(action, digestId, index, now);
    if (timeAction) {
      await ctx.answerCallbackQuery({ text: 'That time has passed. Pick another one.' });
      await ctx.editMessageReplyMarkup({ reply_markup });
      return;
    }
    await ctx.answerCallbackQuery();
    await ctx.reply(`⏰ When should I remind you?\n\n${reminderText}`, { reply_markup, link_preview_options: { is_disabled: true } });
    return;
  }

  // Reminders are sent as Markdown, where a stray symbol would fail the whole message.
  const message = `${stripMarkdown(reminderText)}\n${getEmailUrl(item)}`;
  if (!(await runOnce(ctx, digest, action, index, () => createReminder({ chatId: MY_USER_ID, message, dueDate })))) return;
  const confirmation = `I'll remind you on ${formatDue(dueDate)}`;
  await ctx.answerCallbackQuery({ text: confirmation });
  if (timeAction) await ctx.editMessageText(`✅ ${confirmation}\n\n${reminderText}`, { link_preview_options: { is_disabled: true } });
}
