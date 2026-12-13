import { type Bot, type Context, InlineKeyboard } from 'grammy';
import type { MessageEntity } from 'grammy/types';
import { MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { sendLinkedMessage, WhatsAppNotSentError } from '@services/whatsapp/linked-sender';
import { claimWhatsAppDraft, createWhatsAppDraft, getPendingWhatsAppDraft, setWhatsAppContactMuted, setWhatsAppDraftStatus, type WhatsAppDraft } from '@shared/whatsapp-outbox';
import type { ToolResult } from '../types';
import { MAX_TEXT_LENGTH, rewriteMessage, type RewriteStyle } from './rewrite';

const logger = new Logger('chatbot:whatsapp-draft');

export const DRAFT_CALLBACK_PREFIX = 'wm:';
const EDIT_PROMPT = '✏️ Reply to this message with the new text.';
const ALREADY_HANDLED = 'This draft was already handled or has expired.';
const REWRITE_ACTIONS: Readonly<Record<string, RewriteStyle>> = { short: 'shorter', warm: 'warmer' };

type DraftAction = 'send' | 'cancel' | 'short' | 'warm' | 'edit' | 'show' | 'mute';
export const draftCallback = (action: DraftAction, draft: Pick<WhatsAppDraft, '_id'>) => `${DRAFT_CALLBACK_PREFIX}${action}:${draft._id.toHexString()}`;

// Links the number with an entity rather than Markdown, so names and message texts need no escaping.
function draftMessage({ recipient, text }: WhatsAppDraft, status: string) {
  const { kind, name, phone } = recipient;
  const header = `${status}\n${kind === 'group' ? '👥' : '👤'} ${name}${phone && phone !== name ? ` (${phone})` : ''}`;
  const entities: MessageEntity[] = phone ? [{ type: 'text_link', offset: header.lastIndexOf(phone), length: phone.length, url: `https://wa.me/${phone.slice(1)}` }] : [];
  return { text: `${header}\n\n${text}`, options: { entities, link_preview_options: { is_disabled: true } } };
}

function draftWithButtons(draft: WhatsAppDraft, status = '💬 Send this WhatsApp message?') {
  const { text, options } = draftMessage(draft, status);
  return {
    text,
    options: {
      ...options,
      reply_markup: new InlineKeyboard()
        .text('✅ Send', draftCallback('send', draft))
        .text('❌ Cancel', draftCallback('cancel', draft))
        .row()
        .text('✂️ Shorter', draftCallback('short', draft))
        .text('😊 Warmer', draftCallback('warm', draft))
        .text('✏️ Edit', draftCallback('edit', draft)),
    },
  };
}

async function editDraftMessage(ctx: Context, { text, options }: ReturnType<typeof draftMessage>): Promise<void> {
  await ctx.editMessageText(text, options);
}

// Shown from the stored draft rather than the agent's reply, so what the owner approves is exactly what is sent.
export async function sendDraftApprovals(bot: Bot, chatId: number, toolResults: readonly ToolResult[]): Promise<void> {
  for (const { toolName, data } of toolResults) {
    if (toolName !== 'whatsapp' || typeof data?.draftId !== 'string') continue;
    const draft = await getPendingWhatsAppDraft(data.draftId);
    if (!draft) continue;
    const { text, options } = draftWithButtons(draft);
    await bot.api.sendMessage(chatId, text, options);
  }
}

async function sendDraft(ctx: Context, draft: WhatsAppDraft): Promise<void> {
  try {
    await sendLinkedMessage(draft.recipient.chatId, draft.text);
  } catch (err) {
    if (err instanceof WhatsAppNotSentError) {
      await setWhatsAppDraftStatus(draft._id, 'pending');
      await editDraftMessage(ctx, draftWithButtons(draft, `⚠️ Not sent: ${err.message}`));
      return;
    }
    // The message may already have left, so never offer a resend that could duplicate it.
    logger.error(`WhatsApp send outcome unknown for draft ${draft._id.toHexString()}: ${getErrorMessage(err)}`);
    await setWhatsAppDraftStatus(draft._id, 'unknown');
    await editDraftMessage(ctx, draftMessage(draft, '❓ This may not have been sent. Check WhatsApp before trying again.'));
    return;
  }
  // The message is out: a failed status write must not look like a failed send.
  await setWhatsAppDraftStatus(draft._id, 'sent').catch((err) => logger.error(`Failed to mark WhatsApp draft as sent: ${getErrorMessage(err)}`));
  await editDraftMessage(ctx, draftMessage(draft, '✅ Sent on WhatsApp'));
}

export async function replyWithDraftApproval(ctx: Context, draft: WhatsAppDraft): Promise<void> {
  const { text, options } = draftWithButtons(draft);
  await ctx.reply(text, options);
}

// A new text gets a new draft, so buttons under an older text can never send the newer one.
async function replaceDraft(id: string, text: string): Promise<WhatsAppDraft | null> {
  const previous = await claimWhatsAppDraft(id, 'cancelled');
  return previous && createWhatsAppDraft({ recipient: previous.recipient, text });
}

async function rewriteDraft(ctx: Context, id: string, text: string, style: RewriteStyle): Promise<void> {
  let rewritten: string;
  try {
    rewritten = await rewriteMessage(text, style);
  } catch {
    logger.error('Failed to rewrite a WhatsApp draft.');
    await ctx.reply('Could not rewrite the message. The draft is unchanged.');
    return;
  }
  const draft = await replaceDraft(id, rewritten);
  if (draft) await editDraftMessage(ctx, draftWithButtons(draft));
}

// Actions that leave the decision to send for later. Returns false for send and cancel.
async function handlePreparation(ctx: Context, action: string, id: string): Promise<boolean> {
  if (action === 'send' || action === 'cancel') return false;
  const draft = await getPendingWhatsAppDraft(id);
  if (!draft) {
    await ctx.answerCallbackQuery({ text: ALREADY_HANDLED });
    return true;
  }
  const style = REWRITE_ACTIONS[action];
  await ctx.answerCallbackQuery(style ? { text: 'Rewriting…' } : undefined).catch(() => {});
  if (style) {
    await rewriteDraft(ctx, id, draft.text, style);
  } else if (action === 'show') {
    await replyWithDraftApproval(ctx, draft);
  } else if (action === 'edit') {
    await ctx.reply(`${EDIT_PROMPT}\n\n${draft.text}\n\n#wm:${id}`, { reply_markup: { force_reply: true }, link_preview_options: { is_disabled: true } });
  } else {
    await setWhatsAppContactMuted(draft.recipient.chatId, true);
    await claimWhatsAppDraft(id, 'cancelled');
    await ctx.editMessageText(`🔕 No more suggestions for ${draft.recipient.name}. Ask me to turn them back on anytime.`);
  }
  return true;
}

export async function handleDraftEditReply(ctx: Context): Promise<boolean> {
  const prompt = ctx.message?.reply_to_message;
  if (!prompt?.text?.startsWith(`${EDIT_PROMPT}\n`) || prompt.from?.id !== ctx.me.id || ctx.from?.id !== MY_USER_ID || ctx.chat?.id !== MY_USER_ID) return false;
  const id = /#wm:([a-f0-9]{24})$/.exec(prompt.text)?.[1];
  const text = ctx.message?.text?.trim();
  if (!id || !text) return false;
  if (text.length > MAX_TEXT_LENGTH) {
    await ctx.reply(`The message is limited to ${MAX_TEXT_LENGTH} characters. Reply to the same message with a shorter text.`);
    return true;
  }
  const draft = await replaceDraft(id, text);
  if (draft) await replyWithDraftApproval(ctx, draft);
  else await ctx.reply(ALREADY_HANDLED);
  return true;
}

export async function handleDraftCallback(ctx: Context): Promise<void> {
  const match = /^wm:(send|cancel|short|warm|edit|show|mute):([a-f0-9]{24})$/.exec(ctx.callbackQuery?.data ?? '');
  if (!match || ctx.from?.id !== MY_USER_ID || ctx.chat?.id !== MY_USER_ID) {
    await ctx.answerCallbackQuery();
    return;
  }
  const [, action, id] = match;
  if (await handlePreparation(ctx, action, id)) return;
  const draft = await claimWhatsAppDraft(id, action === 'send' ? 'sending' : 'cancelled');
  if (!draft) {
    await ctx.answerCallbackQuery({ text: ALREADY_HANDLED });
    return;
  }
  await ctx.answerCallbackQuery({ text: action === 'send' ? 'Sending…' : 'Cancelled' }).catch(() => {});
  if (action === 'cancel') {
    await editDraftMessage(ctx, draftMessage(draft, '❌ Cancelled'));
    return;
  }
  await sendDraft(ctx, draft);
}
