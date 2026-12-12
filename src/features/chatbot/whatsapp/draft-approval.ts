import { type Bot, type Context, InlineKeyboard } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { sendLinkedMessage, WhatsAppNotSentError } from '@services/whatsapp/linked-sender';
import { claimWhatsAppDraft, getPendingWhatsAppDraft, setWhatsAppDraftStatus, type WhatsAppDraft } from '@shared/whatsapp-outbox';
import type { ToolResult } from '../types';

const logger = new Logger('chatbot:whatsapp-draft');

export const DRAFT_CALLBACK_PREFIX = 'wm:';

function draftText({ recipient, text }: WhatsAppDraft, status: string): string {
  const details = recipient.phone && recipient.phone !== recipient.name ? ` (${recipient.phone})` : '';
  return `${status}\n${recipient.kind === 'group' ? '👥' : '👤'} ${recipient.name}${details}\n\n${text}`;
}

function draftOptions({ _id }: WhatsAppDraft) {
  const id = _id.toHexString();
  return {
    reply_markup: new InlineKeyboard().text('✅ Send', `${DRAFT_CALLBACK_PREFIX}send:${id}`).text('❌ Cancel', `${DRAFT_CALLBACK_PREFIX}cancel:${id}`),
    link_preview_options: { is_disabled: true },
  };
}

// Shown from the stored draft rather than the agent's reply, so what the owner approves is exactly what is sent.
export async function sendDraftApprovals(bot: Bot, chatId: number, toolResults: readonly ToolResult[]): Promise<void> {
  for (const { toolName, data } of toolResults) {
    if (toolName !== 'whatsapp' || typeof data?.draftId !== 'string') continue;
    const draft = await getPendingWhatsAppDraft(data.draftId);
    if (draft) await bot.api.sendMessage(chatId, draftText(draft, '💬 Send this WhatsApp message?'), draftOptions(draft));
  }
}

async function sendDraft(ctx: Context, draft: WhatsAppDraft): Promise<void> {
  try {
    await sendLinkedMessage(draft.recipient.chatId, draft.text);
  } catch (err) {
    if (err instanceof WhatsAppNotSentError) {
      await setWhatsAppDraftStatus(draft._id, 'pending');
      await ctx.editMessageText(draftText(draft, `⚠️ Not sent: ${err.message}`), draftOptions(draft));
      return;
    }
    // The message may already have left, so never offer a resend that could duplicate it.
    logger.error(`WhatsApp send outcome unknown for draft ${draft._id.toHexString()}: ${getErrorMessage(err)}`);
    await setWhatsAppDraftStatus(draft._id, 'unknown');
    await ctx.editMessageText(draftText(draft, '❓ This may not have been sent. Check WhatsApp before trying again.'));
    return;
  }
  // The message is out: a failed status write must not look like a failed send.
  await setWhatsAppDraftStatus(draft._id, 'sent').catch((err) => logger.error(`Failed to mark WhatsApp draft as sent: ${getErrorMessage(err)}`));
  await ctx.editMessageText(draftText(draft, '✅ Sent on WhatsApp'));
}

export async function handleDraftCallback(ctx: Context): Promise<void> {
  const match = /^wm:(send|cancel):([a-f0-9]{24})$/.exec(ctx.callbackQuery?.data ?? '');
  if (!match || ctx.from?.id !== MY_USER_ID || ctx.chat?.id !== MY_USER_ID) {
    await ctx.answerCallbackQuery();
    return;
  }
  const [, action, id] = match;
  const draft = await claimWhatsAppDraft(id, action === 'send' ? 'sending' : 'cancelled');
  if (!draft) {
    await ctx.answerCallbackQuery({ text: 'This draft was already handled or has expired.' });
    return;
  }
  await ctx.answerCallbackQuery({ text: action === 'send' ? 'Sending…' : 'Cancelled' }).catch(() => {});
  if (action === 'cancel') {
    await ctx.editMessageText(draftText(draft, '❌ Cancelled'));
    return;
  }
  await sendDraft(ctx, draft);
}
