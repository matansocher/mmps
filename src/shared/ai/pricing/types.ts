import type { PriceRates } from '../utils';

export type StoredModelPrice = {
  readonly _id: string; // model name, or WEB_SEARCH_PRICE_KEY
  readonly rates: PriceRates;
  readonly pending?: { readonly id: string; readonly rates: PriceRates }; // new rates waiting for the owner's approval
  readonly updatedAt: Date;
};
