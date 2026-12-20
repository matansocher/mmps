import { addDays, addHours, subHours } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { type Context, InlineKeyboard } from 'grammy';
import { DEFAULT_TIMEZONE, MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { createReminder } from '@shared/reminders';
import { claimWhatsAppNudge, createWhatsAppNudge, getOpenWhatsAppNudge, getWhatsAppChatUrl, releaseWhatsAppNudge, setWhatsAppSuggestions, type WhatsAppNudge } from '@shared/whatsapp-outbox';

const logger = new Logger('chatbot:whatsapp-nudge');

export const NUDGE_CALLBACK_PREFIX = 'wn:';
const MAX_ABOUT_LENGTH = 200;

type NudgeTime = { readonly action: 'hour' | 'before' | 'today' | 'evening' | 'tomorrow'; readonly label: string; readonly date: Date };
export type NudgeData = Parameters<typeof createWhatsAppNudge>[0];

export const nudgeCallback = (action: NudgeTime['action'] | 'show' | 'mute', { _id }: Pick<WhatsAppNudge, '_id'>) => `${NUDGE_CALLBACK_PREFIX}${action}:${_id.toHexString()}`;

// Only times that are still ahead, and before the event if the nudge is about one.
export function getNudgeTimes(now: Date, deadline?: Date): NudgeTime[] {
  const at = (time: string, days = 0) => fromZonedTime(`${formatInTimeZone(addDays(now, days), DEFAULT_TIMEZONE, 'yyyy-MM-dd')}T${time}`, DEFAULT_TIMEZONE);
  const inAnHour = addHours(now, 1);
  const times: NudgeTime[] = [
    { action: 'hour', label: '⏰ In 1 hour', date: inAnHour },
    ...(deadline ? [{ action: 'before' as const, label: '⏰ 2 hours before', date: subHours(deadline, 2) }] : []),
    { action: 'today', label: '🌅 This morning', date: at('09:00') },
    { action: 'evening', label: '🌆 This evening', date: at('19:00') },
    { action: 'tomorrow', label: '🌅 Tomorrow', date: at('09:00', 1) },
  ];
  return times.filter(({ date }) => date >= inAnHour && (!deadline || date < deadline));
}

export function nudgeKeyboard(nudge: WhatsAppNudge, now = new Date()): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const url = getWhatsAppChatUrl(nudge.recipient);
  if (url) keyboard.url('💬 Open chat', url).row();
  for (const [index, { action, label }] of getNudgeTimes(now, nudge.deadline).entries()) {
    keyboard.text(label, nudgeCallback(action, nudge));
    if (index % 2) keyboard.row();
  }
  return keyboard.row().text(`🔕 Don't suggest for ${nudge.recipient.name}`, nudgeCallback('mute', nudge));
}

async function replyWithStoredNudge(ctx: Context, nudge: WhatsAppNudge): Promise<void> {
  const icon = nudge.recipient.kind === 'group' ? '👥' : '💬';
  await ctx.reply(`${icon} ${nudge.recipient.name} · ${nudge.about}`, { reply_markup: nudgeKeyboard(nudge), link_preview_options: { is_disabled: true } });
}

export async function replyWithNudge(ctx: Context, { about, ...data }: NudgeData): Promise<void> {
  await replyWithStoredNudge(ctx, await createWhatsAppNudge({ ...data, about: about.slice(0, MAX_ABOUT_LENGTH) }));
}

// Reminders are sent as Markdown, where a stray symbol in a name would fail the whole message.
export const stripMarkdown = (text: string) => text.replace(/[_*`[\]]/g, ' ');

const reminderText = ({ recipient, about }: WhatsAppNudge) => stripMarkdown(`Write to ${recipient.name} · ${about}`);

async function setReminder(ctx: Context, nudge: WhatsAppNudge, dueDate: Date): Promise<void> {
  if (!(await claimWhatsAppNudge(nudge._id))) {
    await ctx.answerCallbackQuery({ text: 'A reminder was already set.' });
    return;
  }
  try {
    await createReminder({ chatId: MY_USER_ID, message: reminderText(nudge), dueDate, recipient: nudge.recipient });
  } catch (err) {
    logger.error(`Failed to create a reminder from a WhatsApp nudge: ${getErrorMessage(err)}`);
    await releaseWhatsAppNudge(nudge._id);
    await ctx.answerCallbackQuery({ text: 'Could not set the reminder. Please try again.', show_alert: true });
    return;
  }
  const url = getWhatsAppChatUrl(nudge.recipient);
  await ctx.answerCallbackQuery({ text: 'Reminder set' }).catch(() => {});
  await ctx.editMessageText(`${ctx.callbackQuery?.message?.text ?? nudge.recipient.name}\n\n⏰ I'll remind you on ${formatInTimeZone(dueDate, DEFAULT_TIMEZONE, 'EEE d MMM, HH:mm')}`, {
    link_preview_options: { is_disabled: true },
    ...(url && { reply_markup: new InlineKeyboard().url('💬 Open chat', url) }),
  });
}

export async function handleNudgeCallback(ctx: Context): Promise<void> {
  const match = /^wn:(hour|before|today|evening|tomorrow|show|mute):([a-f0-9]{24})$/.exec(ctx.callbackQuery?.data ?? '');
  if (!match || ctx.from?.id !== MY_USER_ID || ctx.chat?.id !== MY_USER_ID) {
    await ctx.answerCallbackQuery();
    return;
  }
  const [, action, id] = match;
  const nudge = await getOpenWhatsAppNudge(id);
  if (!nudge) {
    await ctx.answerCallbackQuery({ text: 'This suggestion was already handled or has expired.' });
    return;
  }
  if (action === 'show') {
    await ctx.answerCallbackQuery();
    await replyWithStoredNudge(ctx, nudge);
    return;
  }
  if (action === 'mute') {
    await setWhatsAppSuggestions(nudge.recipient.chatId, false);
    await claimWhatsAppNudge(nudge._id);
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(`🔕 No more suggestions for ${nudge.recipient.name}. Ask me to turn them back on anytime.`);
    return;
  }
  const time = getNudgeTimes(new Date(), nudge.deadline).find((option) => option.action === action);
  if (!time) {
    await ctx.answerCallbackQuery({ text: 'That time has passed. Pick another one.' });
    await ctx.editMessageReplyMarkup({ reply_markup: nudgeKeyboard(nudge) }).catch(() => {});
    return;
  }
  await setReminder(ctx, nudge, time.date);
}
