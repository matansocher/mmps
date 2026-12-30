import { DEFAULT_PRICES, setCurrentPrices } from '../utils';
import { getModelPrices, seedModelPrices } from './model-price.repository';

export async function loadModelPrices(): Promise<void> {
  await seedModelPrices(DEFAULT_PRICES);
  const stored = await getModelPrices();
  setCurrentPrices(Object.fromEntries(stored.map(({ _id, rates }) => [_id, rates])));
}
