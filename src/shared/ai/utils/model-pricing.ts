import { Logger } from '@core/utils';

const logger = new Logger('ai:model-pricing');

const PER_MILLION = 1_000_000;

export type PriceRates = {
  readonly input?: number; // USD per 1M input tokens
  readonly output?: number; // USD per 1M output tokens
  readonly cachedInput?: number; // USD per 1M cached input tokens (cache hits are billed cheaper)
  readonly cacheWrite?: number; // USD per 1M input tokens written to the prompt cache (billed instead of the input rate)
  readonly perMinute?: number; // USD per minute of audio
  readonly perCall?: number; // USD per call, on top of the tokens
};

export const WEB_SEARCH_PRICE_KEY = 'web-search';

// Starting prices, from https://developers.openai.com/api/docs/pricing. The live prices are in Mongo (`model-prices`):
// a model missing there is seeded from here, and this table is the fallback when Mongo can't be read.
// The monthly `modelPricingCheck` scheduler updates Mongo, not this table.
// Sibling models must each be listed explicitly: prefix matching only resolves dated snapshots
// (e.g. "gpt-4o-2024-08-06"), never a different model that happens to share a prefix.
export const DEFAULT_PRICES: Readonly<Record<string, PriceRates>> = {
  'gpt-4.1': { input: 2.0, output: 8.0, cachedInput: 0.5 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6, cachedInput: 0.1 },
  'gpt-4.1-nano': { input: 0.1, output: 0.4, cachedInput: 0.025 },
  'gpt-4o': { input: 2.5, output: 10.0, cachedInput: 1.25 },
  'gpt-4o-mini': { input: 0.15, output: 0.6, cachedInput: 0.075 },
  'gpt-5': { input: 1.25, output: 10.0, cachedInput: 0.125 },
  'gpt-5-mini': { input: 0.25, output: 2.0, cachedInput: 0.025 },
  'gpt-5-nano': { input: 0.05, output: 0.4, cachedInput: 0.005 },
  'gpt-6-luna': { input: 0.1, output: 0.5, cachedInput: 0.01, cacheWrite: 0.125 },
  'gpt-transcribe': { perMinute: 0.0045 },
  'gpt-image-2.5-flare': { input: 5.0, output: 30.0 }, // text input, image output
  [WEB_SEARCH_PRICE_KEY]: { perCall: 0.01 },
};

// Kept in memory because costs are computed synchronously.
let currentPrices = DEFAULT_PRICES;

export function setCurrentPrices(prices: Readonly<Record<string, PriceRates>>): void {
  // Merged per rate, so a rate added to the defaults later also reaches models that are already stored.
  const merged = Object.entries(prices).map(([model, rates]) => [model, { ...DEFAULT_PRICES[model], ...rates }]);
  currentPrices = { ...DEFAULT_PRICES, ...Object.fromEntries(merged) };
}

export function getCurrentPrice(model: string): PriceRates | undefined {
  return currentPrices[model];
}

export type ModelTokens = {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedInputTokens?: number; // subset of inputTokens that hit the prompt cache
  readonly cacheWriteTokens?: number; // subset of inputTokens written to the prompt cache; never overlaps cachedInputTokens
};

// Cost in USD for a single model's token counts. Cached and cache-write tokens have their own rates
// and are *subsets* of inputTokens, so they're deducted from the full-price portion rather than
// added on top. Unknown model → 0 + warn.
export function computeModelCost(model: string, tokens: ModelTokens): number {
  const { input, output, cachedInput = input, cacheWrite = input } = resolveModelPrice(model) ?? {};
  if (input === undefined || output === undefined || cachedInput === undefined || cacheWrite === undefined) {
    logger.warn(`No price configured for model "${model}"; reporting cost 0`);
    return 0;
  }

  // Guard against a provider reporting more cached tokens than input tokens.
  const cachedTokens = Math.min(Math.max(tokens.cachedInputTokens ?? 0, 0), tokens.inputTokens);
  const cacheWriteTokens = Math.min(Math.max(tokens.cacheWriteTokens ?? 0, 0), tokens.inputTokens - cachedTokens);
  const uncachedTokens = tokens.inputTokens - cachedTokens - cacheWriteTokens;

  return (uncachedTokens * input + cachedTokens * cachedInput + cacheWriteTokens * cacheWrite + tokens.outputTokens * output) / PER_MILLION;
}

// Cost in USD for transcribing audio, which is billed by its length. Unknown model → 0 + warn.
export function computeTranscriptionCost(model: string, seconds: number): number {
  const pricePerMinute = currentPrices[model]?.perMinute;
  if (pricePerMinute === undefined) {
    logger.warn(`No transcription price configured for model "${model}"; reporting cost 0`);
    return 0;
  }
  return (seconds / 60) * pricePerMinute;
}

// Cost in USD for generating an image from a text prompt. Unknown model → 0 + warn.
export function computeImageCost(model: string, { inputTokens, outputTokens }: ModelTokens): number {
  const { input, output } = currentPrices[model] ?? {};
  if (input === undefined || output === undefined) {
    logger.warn(`No image price configured for model "${model}"; reporting cost 0`);
    return 0;
  }
  return (inputTokens * input + outputTokens * output) / PER_MILLION;
}

export function computeWebSearchCost(searches: number): number {
  return searches * (currentPrices[WEB_SEARCH_PRICE_KEY].perCall ?? 0);
}

// Resolves dated model snapshots (e.g. "gpt-4.1-mini-2025-04-14") to their base price. Only a
// date suffix is treated as the same model — a bare name suffix like "gpt-5-mini" is a genuinely
// different model with different pricing, so it must have its own entry rather than silently
// inheriting "gpt-5" rates.
function resolveModelPrice(model: string): PriceRates | undefined {
  if (currentPrices[model]) {
    return currentPrices[model];
  }
  const snapshotMatch = model.match(/^(.*)-\d{4}-\d{2}-\d{2}$/);
  return snapshotMatch ? currentPrices[snapshotMatch[1]] : undefined;
}
