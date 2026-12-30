import type { Context, InlineKeyboard } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { buildInlineKeyboard } from '@services/telegram';
import { approvePendingModelPrice, dismissPendingModelPrice, loadModelPrices } from '@shared/ai';

export const MODEL_PRICE_CALLBACK_PREFIX = 'modelprice:';

export function buildPriceApprovalKeyboard(pendingId: string): InlineKeyboard {
  return buildInlineKeyboard(
    [
      { text: '✅ Approve', data: `${MODEL_PRICE_CALLBACK_PREFIX}approve:${pendingId}` },
      { text: '✖️ Ignore', data: `${MODEL_PRICE_CALLBACK_PREFIX}ignore:${pendingId}` },
    ],
    2,
  );
}

export async function handleModelPriceCallback(ctx: Context): Promise<void> {
  const match = /^modelprice:(approve|ignore):([a-f0-9]{16})$/.exec(ctx.callbackQuery?.data ?? '');
  if (!match || ctx.from?.id !== MY_USER_ID) {
    await ctx.answerCallbackQuery();
    return;
  }
  const [, action, id] = match;
  const isApproved = action === 'approve';
  const price = isApproved ? await approvePendingModelPrice(id) : await dismissPendingModelPrice(id);
  if (!price) {
    await ctx.answerCallbackQuery({ text: 'This price change is no longer pending.' });
    return;
  }
  if (isApproved) await loadModelPrices();
  await ctx.answerCallbackQuery({ text: isApproved ? 'Updated' : 'Ignored' }).catch(() => {});
  await ctx.editMessageText(isApproved ? `✅ ${price._id}: the new price is in use.` : `✖️ ${price._id}: kept the old price. I'll ask again next month if it still differs.`);
}
