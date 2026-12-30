import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  approvePendingModelPrice,
  clearPendingModelPrices,
  dismissPendingModelPrice,
  getModelPrices,
  saveModelPrice,
  savePendingModelPrice,
  seedModelPrices,
} from '@shared/ai/pricing/model-price.repository';
import { clearCollection, startMongoContainer, stopMongoContainer } from './helpers/mongo-container';

const DB_NAME = 'Chatbot';
const COLLECTION_NAME = 'model-prices';

describe('model price repository', () => {
  beforeAll(async () => {
    await startMongoContainer(DB_NAME);
  }, 30_000);

  afterEach(async () => {
    await clearCollection(DB_NAME, COLLECTION_NAME);
  });

  afterAll(async () => {
    await stopMongoContainer();
  });

  it('should add missing models without overwriting stored prices', async () => {
    await saveModelPrice('a', { input: 5 });
    await seedModelPrices({ a: { input: 1 }, b: { input: 2 } });
    const prices = await getModelPrices();
    expect(Object.fromEntries(prices.map(({ _id, rates }) => [_id, rates]))).toEqual({ a: { input: 5 }, b: { input: 2 } });
  });

  it('should apply an approved price once', async () => {
    await saveModelPrice('a', { input: 1, output: 2 });
    const id = await savePendingModelPrice('a', { input: 10 });
    const approved = await approvePendingModelPrice(id);
    expect(approved).toEqual({ _id: 'a', rates: { input: 10 }, updatedAt: expect.any(Date) });
    expect(await approvePendingModelPrice(id)).toEqual(null);
  });

  it('should keep the old price when dismissed or cleared', async () => {
    await saveModelPrice('a', { input: 1 });
    const dismissedId = await savePendingModelPrice('a', { input: 10 });
    expect((await dismissPendingModelPrice(dismissedId))?.rates).toEqual({ input: 1 });
    const clearedId = await savePendingModelPrice('a', { input: 10 });
    await clearPendingModelPrices();
    expect(await approvePendingModelPrice(clearedId)).toEqual(null);
    expect((await getModelPrices())[0].rates).toEqual({ input: 1 });
  });
});
