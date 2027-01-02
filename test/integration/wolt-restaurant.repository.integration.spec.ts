import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { WoltRestaurant } from '@shared/wolt';
import { ensureRestaurantIndexes, getKnownRestaurants, saveKnownRestaurants } from '@shared/wolt/mongo/restaurant';
import { clearCollection, startMongoContainer, stopMongoContainer } from './helpers/mongo-container';

const DB_NAME = 'Wolt';
const COLLECTION_NAME = 'Restaurant';

describe('wolt restaurant repository', () => {
  const pizza: WoltRestaurant = { id: 'venue-1', name: 'Pizza Place', isOnline: true, slug: 'pizza', area: 'tel-aviv', link: 'l' };

  beforeAll(async () => {
    await startMongoContainer(DB_NAME);
    await ensureRestaurantIndexes(60 * 60);
  }, 30_000);

  afterEach(async () => {
    await clearCollection(DB_NAME, COLLECTION_NAME);
  });

  afterAll(async () => {
    await stopMongoContainer();
  });

  it('should load saved restaurants as missing, without the availability or empty fields', async () => {
    const seenAt = new Date();
    await saveKnownRestaurants([{ ...pizza, photo: undefined }], seenAt);

    expect(await getKnownRestaurants()).toStrictEqual([{ restaurant: { ...pizza, isOnline: false, isMissing: true }, lastSeenAt: seenAt.getTime() }]);
  });

  it('should update a restaurant that was already saved', async () => {
    const seenAt = new Date();
    await saveKnownRestaurants([pizza], new Date(seenAt.getTime() - 1000));
    await saveKnownRestaurants([{ ...pizza, name: 'Pizza Palace' }], seenAt);

    const known = await getKnownRestaurants();
    expect(known.map(({ restaurant, lastSeenAt }) => [restaurant.name, lastSeenAt])).toEqual([['Pizza Palace', seenAt.getTime()]]);
  });

  it('should accept an empty list', async () => {
    await saveKnownRestaurants([], new Date());

    expect(await getKnownRestaurants()).toEqual([]);
  });
});
