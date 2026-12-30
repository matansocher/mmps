import type { Bot } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { clearPendingModelPrices, getCurrentPrice, loadModelPrices, saveModelPrice, savePendingModelPrice } from '@shared/ai';
import { buildPriceApprovalKeyboard, comparePrice, describeChange, parseLivePrices } from '../model-prices';

const logger = new Logger('chatbot:scheduler:model-pricing-check');

// OpenAI publishes a markdown twin of every docs page, so pricing can be compared without scraping HTML.
const PRICING_DOC_URL = 'https://developers.openai.com/api/docs/pricing.md';

// Monthly check that the stored prices still match OpenAI's published ones. Normal changes are saved and used right away;
// suspicious ones wait for approval. Stays silent when everything matches.
export async function modelPricingCheck(bot: Bot): Promise<void> {
  try {
    const response = await fetch(PRICING_DOC_URL);
    if (!response.ok) {
      throw new Error(`Pricing docs request failed with status ${response.status}`);
    }
    const livePrices = Object.entries(parseLivePrices(await response.text()));

    await loadModelPrices();
    // Every check starts over, so buttons from an earlier month can't apply an outdated price.
    await clearPendingModelPrices();

    const compared = livePrices.map(([model, live]) => {
      const current = getCurrentPrice(model) ?? {};
      return { model, current, live, status: comparePrice(current, live) };
    });
    const changed = compared.filter(({ status }) => status === 'changed');
    const missing = compared.filter(({ status }) => status === 'missing');
    const suspicious = compared.filter(({ status }) => status === 'suspicious');
    logger.log(`Checked ${compared.length} prices: ${changed.length} changed, ${suspicious.length} suspicious, ${missing.length} missing`);

    if (changed.length) {
      await Promise.all(changed.map(({ model, live }) => saveModelPrice(model, live)));
      await loadModelPrices();
      const changes = changed.map(({ model, current, live }) => describeChange(model, current, live));
      await bot.api.sendMessage(MY_USER_ID, ['💰 OpenAI prices changed. I updated them:', '', ...changes, '', PRICING_DOC_URL].join('\n'));
    }

    if (missing.length) {
      const changes = missing.map(({ model, current, live }) => describeChange(model, current, live));
      await bot.api.sendMessage(MY_USER_ID, ["⚠️ Some prices are no longer on OpenAI's pricing page. I kept the old ones:", '', ...changes, '', PRICING_DOC_URL].join('\n'));
    }

    for (const { model, current, live } of suspicious) {
      const pendingId = await savePendingModelPrice(model, live);
      const text = ['❓ This price change looks unusual, so I kept the old price:', '', describeChange(model, current, live), '', PRICING_DOC_URL].join('\n');
      await bot.api.sendMessage(MY_USER_ID, text, { reply_markup: buildPriceApprovalKeyboard(pendingId) });
    }
  } catch (err) {
    logger.error(`Failed to verify model pricing: ${getErrorMessage(err)}`);
    await bot.api.sendMessage(MY_USER_ID, `⚠️ The monthly OpenAI price check failed. Worth a manual look: ${PRICING_DOC_URL}`).catch(() => {});
  }
}
