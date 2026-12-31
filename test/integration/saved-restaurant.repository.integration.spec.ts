import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getSavedRestaurant, removeSavedRestaurant, saveRestaurant } from '@shared/restaurants';
import { clearCollection, startMongoContainer, stopMongoContainer } from './helpers/mongo-container';

const DB_NAME = 'Chatbot';
const COLLECTION_NAME = 'SavedRestaurant';
const COLLECTIVE = { title: 'קולקטיב הוד השרון', platform: 'ontopo', restaurantId: '68676580' } as const;

describe('saved restaurant repository', () => {
  beforeAll(async () => {
    await startMongoContainer(DB_NAME);
  }, 30_000);

  afterEach(async () => {
    await clearCollection(DB_NAME, COLLECTION_NAME);
  });

  afterAll(async () => {
    await stopMongoContainer();
  });

  it('should find a restaurant by any of its names, ignoring case and spaces', async () => {
    await saveRestaurant(['קולקטיב', 'The Collective'], COLLECTIVE);
    expect(await getSavedRestaurant(['other', ' the  collective '])).toMatchObject(COLLECTIVE);
    expect(await getSavedRestaurant(['קולקטיב'])).toMatchObject(COLLECTIVE);
    expect(await getSavedRestaurant(['other'])).toEqual(null);
  });

  it('should replace the restaurant when a name is saved again', async () => {
    await saveRestaurant(['collective'], COLLECTIVE);
    await saveRestaurant(['Collective'], { ...COLLECTIVE, restaurantId: '1' });
    expect((await getSavedRestaurant(['collective']))?.restaurantId).toEqual('1');
    expect((await removeSavedRestaurant(['collective'])).deletedCount).toEqual(1);
  });
});
