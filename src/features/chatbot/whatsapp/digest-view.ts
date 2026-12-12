import { formatInTimeZone } from 'date-fns-tz';
import { type Context, InlineKeyboard } from 'grammy';
import { DEFAULT_TIMEZONE, MY_USER_ID } from '@core/config';
import { Logger } from '@core/utils';
import { createWhatsAppDraft, getWhatsAppContact, savePersonFact, saveWhatsAppFollowUp, toRecipient, type WhatsAppRecipient } from '@shared/whatsapp-outbox';
import type { ChatbotService } from '../chatbot.service';
import { executeWhatsAppAction, isFutureSuggestion, isSelectableSuggestion, suggestionLabel, WHATSAPP_ACTION_PREFIX } from './actions';
import { type DigestView, digestViews } from './digest.repository';
import { replyWithDraftApproval } from './draft-approval';
import { runIdeaLookup } from './idea-lookup';
import { saveDislikedIdea } from './idea.repository';

type ProactiveRecorder = Pick<ChatbotService, 'recordProactiveMessage'>;

const PER_PAGE = 4;
const MAX_NAME_LENGTH = 40;
const logger = new Logger('chatbot:whatsapp-view');
const forcePrompt = 'מתי לקבוע? השיבו להודעה הזו בתאריך ושעה לפי שעון ישראל: YYYY-MM-DD HH:mm';
const privateOwner = (ctx: Context) => ctx.chat?.type === 'private' && ctx.chat.id === MY_USER_ID && ctx.from?.id === MY_USER_ID;
const shortName = (name: string) => name.slice(0, MAX_NAME_LENGTH);
const available = (id: string) => ({ _id: id, expiresAt: { $gt: new Date() } });
const button = (view: DigestView, mode: string, index: number) => `wd:${view._id}:${mode}:${index}`;

async function getRecipient({ contactId, name }: { readonly contactId: string; readonly name: string }): Promise<WhatsAppRecipient> {
  return toRecipient((await getWhatsAppContact(contactId)) ?? { _id: contactId, pushName: name });
}

// Marks a one-tap suggestion as done and redraws the first page, where these suggestions are shown.
async function completeSuggestion(ctx: Context, view: DigestView, key: string) {
  await digestViews().updateOne(available(view._id), { $set: { [`claimed.${key}`]: true } });
  const screen = digestScreen({ ...view, claimed: { ...view.claimed, [key]: true } });
  await ctx.editMessageText(screen.text, screen.options);
}

export function digestScreen(view: DigestView, mode: 'a' | 'r' = 'a', page = 0, now = new Date()) {
  const keyboard = new InlineKeyboard();
  const lines = [`WhatsApp · ${view.day}`];
  const count = mode === 'a' ? Math.ceil(view.actions.length / PER_PAGE) : view.recaps.length;
  if (!Number.isSafeInteger(page) || page < 0 || page >= Math.max(1, count)) throw new Error('Invalid WhatsApp digest page');
  if (mode === 'r') {
    lines.push(view.recaps[page]);
  } else {
    lines.push(view.actions.length ? 'מה דורש תשומת לב?' : 'אין פעולות שמחכות לך.');
    for (const [offset, action] of view.actions.slice(page * PER_PAGE, (page + 1) * PER_PAGE).entries()) {
      const index = page * PER_PAGE + offset;
      const exact = isFutureSuggestion(action, now);
      const icon = action.type === 'calendar' ? '📅' : '⏰';
      const label = action.type === 'calendar' ? 'אירוע' : 'תזכורת';
      const status = view.claimed?.[index] ? ' · נשלחה בקשת יצירה' : '';
      lines.push(
        `${index + 1}. ${icon} ${action.title} · ${action.localStart?.replace('T', ' ') ?? 'ללא מועד'}${action.localEnd ? ` – ${action.localEnd.replace('T', ' ')}` : exact && action.type === 'calendar' ? ' (30 דק׳)' : ''}${status}\n${(action.source ?? '').slice(0, 100)}`,
      );
      if (!status && isSelectableSuggestion(action, now)) keyboard.text(`${index + 1} · ${exact ? `יצירת ${label}` : 'בחירת מועד…'}`, button(view, exact ? 'c' : 'p', index)).row();
    }
  }
  if (mode === 'a' && page === 0 && view.messages?.length) {
    lines.push(`הודעות שכדאי לשלוח:\n${view.messages.map(({ name, about }) => `💬 ${shortName(name)} · ${about}`).join('\n')}`);
    for (const [index, { name }] of view.messages.entries()) keyboard.text(`💬 הודעה ל${name.slice(0, 30)}`, button(view, 'm', index)).row();
  }
  if (mode === 'a' && page === 0 && view.followUps?.length) {
    const items = view.followUps.map(({ name, event, date }, index) => `${view.claimed?.[`f${index}`] ? '✅' : '🤞'} ${shortName(name)} · ${event} · ${date}`);
    lines.push(`לשאול אחר כך איך היה?\n${items.join('\n')}`);
    for (const [index, { name }] of view.followUps.entries()) if (!view.claimed?.[`f${index}`]) keyboard.text(`🤞 להזכיר לי לשאול את ${name.slice(0, 30)}`, button(view, 'f', index)).row();
  }
  if (mode === 'a' && page === 0 && view.facts?.length) {
    lines.push(`לזכור על אנשים?\n${view.facts.map(({ name, fact }, index) => `${view.claimed?.[`k${index}`] ? '✅' : '🧠'} ${shortName(name)} · ${fact}`).join('\n')}`);
    for (const [index, { name, fact }] of view.facts.entries())
      if (!view.claimed?.[`k${index}`]) keyboard.text(`🧠 לזכור: ${name.slice(0, 20)} · ${fact.slice(0, 30)}`, button(view, 'k', index)).row();
  }
  if (mode === 'a' && page === 0 && view.idea && !view.claimed?.x0) {
    const { name, reason, kind, request } = view.idea;
    lines.push(`✨ רעיון · ${shortName(name)}\n${reason}${kind === 'lookup' ? `\n🔎 ${request}` : ''}`);
    if (!view.claimed?.i0) keyboard.text(kind === 'lookup' ? '✨ לבדוק' : '✨ הצגת ההודעה', button(view, 'i', 0));
    keyboard.text('👎 לא שימושי', button(view, 'x', 0)).row();
  }
  if (page > 0) keyboard.text('הקודם', button(view, mode, page - 1));
  if (page + 1 < count) keyboard.text('הבא', button(view, mode, page + 1));
  keyboard.row();
  if (mode === 'r' || view.recaps.length) keyboard.text(mode === 'r' ? 'חזרה לפעולות' : 'הצגת הסיכומים לפי שיחה', button(view, mode === 'r' ? 'a' : 'r', 0));
  return { text: lines.join('\n\n'), options: { reply_markup: keyboard, link_preview_options: { is_disabled: true } } };
}

async function showIdea(ctx: Context, view: DigestView, recorder: ProactiveRecorder) {
  const { idea } = view;
  if (!idea || view.claimed?.x0) return ctx.answerCallbackQuery({ text: 'הרעיון אינו זמין.' });
  if (idea.kind === 'message') {
    await ctx.answerCallbackQuery();
    return replyWithDraftApproval(ctx, await createWhatsAppDraft({ recipient: await getRecipient(idea), text: idea.request }));
  }
  const claimed = await digestViews().updateOne({ ...available(view._id), 'claimed.i0': { $exists: false } }, { $set: { 'claimed.i0': true } });
  if (!claimed.modifiedCount) return ctx.answerCallbackQuery({ text: 'הרעיון כבר נבדק.' });
  await ctx.answerCallbackQuery({ text: 'בודק…' }).catch(() => logger.warn('WhatsApp callback acknowledgement expired.'));
  let answer: string;
  try {
    answer = await runIdeaLookup(idea.request);
  } catch {
    logger.error('WhatsApp idea lookup failed.');
    await digestViews().updateOne(available(view._id), { $unset: { 'claimed.i0': '' } });
    return ctx.reply('הבדיקה לא הצליחה. אפשר לנסות שוב.');
  }
  await ctx.reply(`✨ ${answer}`, { link_preview_options: { is_disabled: true } });
  // Lets the owner continue in the chat, such as asking to add it to the calendar.
  await recorder.recordProactiveMessage(MY_USER_ID, `${idea.reason}\n${answer}`, 'whatsapp-idea');
  return completeSuggestion(ctx, view, 'i0');
}

export async function handleDigestCallback(ctx: Context, recorder: ProactiveRecorder) {
  const match = /^wd:([a-f0-9]{24}):([arpcmfkix]):(\d+)(?::(\d{4}-\d\d-\d\dT\d\d:\d\d))?$/.exec(ctx.callbackQuery?.data ?? '');
  const view = privateOwner(ctx) && match ? await digestViews().findOne(available(match[1])) : null;
  if (!match || !view) return ctx.answerCallbackQuery({ text: 'הסיכום אינו זמין.' });
  const [, , mode, raw, selected] = match;
  const index = Number(raw);
  if (mode === 'a' || mode === 'r') {
    const screen = digestScreen(view, mode, index);
    await ctx.answerCallbackQuery();
    return ctx.editMessageText(screen.text, screen.options);
  }
  if (mode === 'm') {
    const message = view.messages?.[index];
    if (!message) return ctx.answerCallbackQuery({ text: 'ההודעה אינה זמינה.' });
    await ctx.answerCallbackQuery();
    return replyWithDraftApproval(ctx, await createWhatsAppDraft({ recipient: await getRecipient(message), text: message.text }));
  }
  if (mode === 'i') return showIdea(ctx, view, recorder);
  if (mode === 'x') {
    if (!view.idea) return ctx.answerCallbackQuery({ text: 'הרעיון אינו זמין.' });
    await saveDislikedIdea(view._id, view.idea.reason);
    await ctx.answerCallbackQuery({ text: 'תודה, אלמד מזה.' });
    return completeSuggestion(ctx, view, 'x0');
  }
  if (mode === 'k') {
    const item = view.facts?.[index];
    if (!item || view.claimed?.[`k${index}`]) return ctx.answerCallbackQuery({ text: 'ההצעה אינה זמינה.' });
    await savePersonFact({ chatId: item.contactId, name: (await getRecipient(item)).name, fact: item.fact });
    await ctx.answerCallbackQuery({ text: 'נשמר.' });
    return completeSuggestion(ctx, view, `k${index}`);
  }
  if (mode === 'f') {
    const followUp = view.followUps?.[index];
    if (!followUp || view.claimed?.[`f${index}`]) return ctx.answerCallbackQuery({ text: 'ההצעה אינה זמינה.' });
    await saveWhatsAppFollowUp({ recipient: await getRecipient(followUp), event: followUp.event, date: followUp.date });
    await ctx.answerCallbackQuery({ text: `אזכיר לך בערב של ${followUp.date}.` });
    return completeSuggestion(ctx, view, `f${index}`);
  }
  const item = view.actions[index];
  const now = new Date();
  if (!item || view.claimed?.[index] || !isSelectableSuggestion(item, now)) return ctx.answerCallbackQuery({ text: 'הפעולה אינה זמינה.' });
  const { source, ...action } = item;
  if (mode === 'p' && !isFutureSuggestion(action, now)) {
    await ctx.answerCallbackQuery();
    return ctx.reply(`${forcePrompt}\n${source ?? ''} · ${action.title}${action.localStart ? ` · ${action.localStart}` : ''}\n#wd:${view._id}:${index}`, { reply_markup: { force_reply: true } });
  }
  if (selected && isFutureSuggestion(action, now)) return ctx.answerCallbackQuery({ text: 'המועד כבר נקבע.' });
  const proposal = selected ? { ...action, localStart: selected } : action;
  if (mode !== 'c' || !isFutureSuggestion(proposal, now)) return ctx.answerCallbackQuery({ text: 'יש לבחור מועד עתידי.' });
  const key = `claimed.${index}`;
  const claimed = await digestViews().updateOne({ ...available(view._id), [key]: { $exists: false } }, { $set: { [key]: true } });
  if (!claimed.modifiedCount) return ctx.answerCallbackQuery({ text: 'הפעולה כבר טופלה.' });
  await ctx.answerCallbackQuery().catch(() => logger.warn('WhatsApp callback acknowledgement expired.'));
  const result = await executeWhatsAppAction(WHATSAPP_ACTION_PREFIX + JSON.stringify(proposal)).catch(() => {
    logger.error('WhatsApp approval outcome uncertain; not retrying automatically.');
    return { ok: false, text: 'לא ניתן לאשר שהפעולה הושלמה. בדקו לפני יצירה נוספת.' };
  });
  if (selected) {
    await ctx.editMessageText(`${result.ok ? '✅' : '❌'} ${result.text}`);
  } else {
    const screen = digestScreen({ ...view, claimed: { ...view.claimed, [index]: true } }, 'a', Math.floor(index / PER_PAGE));
    await ctx.editMessageText(screen.text, screen.options);
    await ctx.reply(`${result.ok ? '✅' : '❌'} ${result.text}`);
  }
}

export async function handleDigestTimeReply(ctx: Context): Promise<boolean> {
  const reply = ctx.message?.reply_to_message;
  if (!reply?.text?.startsWith(`${forcePrompt}\n`) || !privateOwner(ctx) || reply.from?.id !== ctx.me.id) return false;
  const match = /#wd:([a-f0-9]{24}):(\d+)$/.exec(reply.text);
  const view = match && (await digestViews().findOne(available(match[1])));
  const index = Number(match?.[2]);
  const item = view?.actions[index];
  const now = new Date();
  if (!item || view.claimed?.[index] || !isSelectableSuggestion(item, now) || isFutureSuggestion(item, now)) {
    await ctx.reply('ההצעה אינה זמינה.');
    return true;
  }
  const localStart = ctx.message?.text?.trim().replace(' ', 'T');
  if (!localStart || !isFutureSuggestion({ ...item, localStart }, now)) {
    await ctx.reply(`${forcePrompt}\nנדרש מועד עתידי. התאריך היום: ${formatInTimeZone(now, DEFAULT_TIMEZONE, 'yyyy-MM-dd')}.\n${item.title}\n#wd:${view._id}:${index}`, {
      reply_markup: { force_reply: true },
    });
    return true;
  }
  await ctx.reply(`${item.source}\n${suggestionLabel({ ...item, localStart })}`, { reply_markup: new InlineKeyboard().text('אישור יצירה', `${button(view, 'c', index)}:${localStart}`) });
  return true;
}
