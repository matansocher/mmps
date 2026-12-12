import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { addSubscription, archiveSubscription, ensureSubscriptionIndexes, getActiveSubscriptions, getExpiredSubscriptions, getSubscription, getTopBy } from '@shared/wolt/mongo/subscription';
import { clearCollection, startMongoContainer, stopMongoContainer } from './helpers/mongo-container';

const DB_NAME = 'Wolt';
const COLLECTION_NAME = 'Subscription';

async function subscribe(...args: Parameters<typeof addSubscription>) {
  const result = await addSubscription(...args);
  if (!result) throw new Error('The subscription was not created');
  return result.insertedId;
}

describe('wolt subscription repository', () => {
  beforeAll(async () => {
    await startMongoContainer(DB_NAME);
    await ensureSubscriptionIndexes();
  }, 30_000);

  afterEach(async () => {
    await clearCollection(DB_NAME, COLLECTION_NAME);
  });

  afterAll(async () => {
    await stopMongoContainer();
  });

  describe('addSubscription', () => {
    it('should create an active subscription', async () => {
      const result = await addSubscription(100, 'Pizza Place', 'https://photo.jpg');

      expect(result?.acknowledged).toBe(true);

      const sub = await getSubscription(100, 'Pizza Place');
      expect(sub).not.toBeNull();
      expect(sub?.isActive).toBe(true);
      expect(sub?.restaurantPhoto).toBe('https://photo.jpg');
    });

    it('should not create a second active subscription for the same venue', async () => {
      await addSubscription(100, 'Pizza Place', 'a.jpg', 'venue-1');

      const result = await addSubscription(100, 'Pizza Place', 'b.jpg', 'venue-1');

      expect(result).toBeNull();
      expect(await getActiveSubscriptions(100)).toHaveLength(1);
    });

    it('should allow two branches that share a name', async () => {
      await addSubscription(100, 'Pizza Place', 'a.jpg', 'venue-1');
      await addSubscription(100, 'Pizza Place', 'b.jpg', 'venue-2');

      expect(await getActiveSubscriptions(100)).toHaveLength(2);
    });

    it('should allow subscribing again after the previous subscription was archived', async () => {
      const insertedId = await subscribe(100, 'Pizza Place', 'a.jpg', 'venue-1');
      await archiveSubscription(insertedId, true);

      await addSubscription(100, 'Pizza Place', 'b.jpg', 'venue-1');

      expect(await getActiveSubscriptions(100)).toHaveLength(1);
    });
  });

  describe('getActiveSubscriptions', () => {
    it('should return all active subscriptions when no chatId provided', async () => {
      await addSubscription(100, 'Restaurant A', 'a.jpg');
      await addSubscription(200, 'Restaurant B', 'b.jpg');

      const active = await getActiveSubscriptions();

      expect(active).toHaveLength(2);
    });

    it('should filter by chatId when provided', async () => {
      await addSubscription(100, 'Restaurant A', 'a.jpg');
      await addSubscription(200, 'Restaurant B', 'b.jpg');

      const active = await getActiveSubscriptions(100);

      expect(active).toHaveLength(1);
      expect(active[0].chatId).toBe(100);
    });

    it('should not return archived subscriptions', async () => {
      const insertedId = await subscribe(100, 'Restaurant A', 'a.jpg');
      await archiveSubscription(insertedId, true);

      const active = await getActiveSubscriptions(100);

      expect(active).toHaveLength(0);
    });
  });

  describe('ensureSubscriptionIndexes', () => {
    it('should replace the legacy name index and be safe to run again', async () => {
      const { getMongoCollection } = await import('@core/mongo');
      const collection = getMongoCollection(DB_NAME, COLLECTION_NAME);
      await collection.dropIndexes();
      await collection.createIndex({ chatId: 1, restaurant: 1 }, { unique: true, partialFilterExpression: { isActive: true } });

      await ensureSubscriptionIndexes();
      await ensureSubscriptionIndexes();

      const names = (await collection.indexes()).map((i) => i.name);
      expect(names).not.toContain('chatId_1_restaurant_1');
      expect(names).toContain('chatId_1_restaurantId_1');
    });
  });

  describe('archiveSubscription', () => {
    it('should set isActive to false and record success status', async () => {
      const insertedId = await subscribe(300, 'Sushi Bar', 'sushi.jpg');

      expect(await archiveSubscription(insertedId, true)).toBe(true);

      const sub = await getSubscription(300, 'Sushi Bar');
      expect(sub).toBeNull(); // getSubscription filters by isActive: true
    });

    it('should only archive that record, not a replacement with the same name', async () => {
      const oldId = await subscribe(300, 'Burger Joint', 'burger.jpg', 'venue-1');
      await archiveSubscription(oldId, false);
      await addSubscription(300, 'Burger Joint', 'burger.jpg', 'venue-1');

      expect(await archiveSubscription(oldId, true)).toBe(false);

      const active = await getActiveSubscriptions(300);
      expect(active).toHaveLength(1);
      expect(active[0].restaurant).toBe('Burger Joint');
    });
  });

  describe('getExpiredSubscriptions', () => {
    it('should return subscriptions older than the expiration hours', async () => {
      // Insert a subscription with createdAt in the past (25 hours ago)
      const { getMongoCollection } = await import('@core/mongo');
      const collection = getMongoCollection(DB_NAME, COLLECTION_NAME);
      await collection.insertOne({
        chatId: 400,
        restaurant: 'Old Place',
        restaurantPhoto: 'old.jpg',
        isActive: true,
        createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      });
      // Insert a fresh subscription
      await addSubscription(400, 'New Place', 'new.jpg');

      const expired = await getExpiredSubscriptions(24);

      expect(expired).toHaveLength(1);
      expect(expired[0].restaurant).toBe('Old Place');
    });

    it('should not return archived subscriptions even if old', async () => {
      const { getMongoCollection } = await import('@core/mongo');
      const collection = getMongoCollection(DB_NAME, COLLECTION_NAME);
      await collection.insertOne({
        chatId: 500,
        restaurant: 'Archived Old',
        restaurantPhoto: 'x.jpg',
        isActive: false,
        createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000),
      });

      const expired = await getExpiredSubscriptions(24);

      expect(expired).toHaveLength(0);
    });
  });

  describe('getTopBy', () => {
    it('should return top restaurants by count', async () => {
      await addSubscription(1, 'Pizza', 'p.jpg');
      await addSubscription(2, 'Pizza', 'p.jpg');
      await addSubscription(3, 'Pizza', 'p.jpg');
      await addSubscription(1, 'Burger', 'b.jpg');
      await addSubscription(2, 'Burger', 'b.jpg');
      await addSubscription(1, 'Sushi', 's.jpg');

      const top = await getTopBy('restaurant', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));

      expect(top[0]._id).toBe('Pizza');
      expect(top[0].count).toBe(3);
      expect(top[1]._id).toBe('Burger');
      expect(top[1].count).toBe(2);
    });

    it('should return top users by subscription count', async () => {
      await addSubscription(10, 'A', 'a.jpg');
      await addSubscription(10, 'B', 'b.jpg');
      await addSubscription(10, 'C', 'c.jpg');
      await addSubscription(20, 'D', 'd.jpg');

      const top = await getTopBy('chatId', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));

      expect(top[0]._id).toBe(10);
      expect(top[0].count).toBe(3);
    });

    it('should ignore subscriptions created before the given date', async () => {
      await addSubscription(10, 'Recent', 'r.jpg');
      const { getMongoCollection } = await import('@core/mongo');
      await getMongoCollection(DB_NAME, COLLECTION_NAME).insertOne({ chatId: 20, restaurant: 'Old', isActive: false, createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) });

      const top = await getTopBy('restaurant', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));

      expect(top.map(({ _id }) => _id)).toEqual(['Recent']);
    });
  });
});
