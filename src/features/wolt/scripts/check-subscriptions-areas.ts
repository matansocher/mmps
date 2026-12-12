import { config } from 'dotenv';
import { MongoClient } from 'mongodb';
import { join } from 'node:path';
import { cwd, env } from 'node:process';
import { getErrorMessage, Logger } from '@core/utils';
import { DB_NAME, Subscription } from '@shared/wolt';
import { getRestaurantsList } from '../utils';

const logger = new Logger('wolt:script:check-subscriptions-areas');

async function main() {
  config({ path: join(cwd(), '.env.serve') });
  if (!env.MONGO_DB_URL) throw new Error('Missing MONGO_DB_URL in env');
  const client = new MongoClient(env.MONGO_DB_URL);

  try {
    await client.connect();
    logger.log('Connected to MongoDB.');

    const subscriptionsCollection = client.db(DB_NAME).collection('Subscription');

    const [{ restaurants }, subscriptions] = await Promise.all([getRestaurantsList(), subscriptionsCollection.find().toArray()]);
    const restaurantsCount: Record<string, number> = {};
    const areasCount: Record<string, number> = {};

    for (const subscription of subscriptions as Subscription[]) {
      if (restaurantsCount[subscription.restaurant]) {
        restaurantsCount[subscription.restaurant] += 1;
      } else {
        restaurantsCount[subscription.restaurant] = 1;
      }
    }

    for (const restaurantName in restaurantsCount) {
      const relevantRestaurant = restaurants.find((r) => r.name === restaurantName);
      if (!relevantRestaurant) {
        continue;
      }

      if (areasCount[relevantRestaurant.area]) {
        areasCount[relevantRestaurant.area] += 1;
      } else {
        areasCount[relevantRestaurant.area] = 1;
      }
    }

    logger.log(`restaurantsCount: ${JSON.stringify(restaurantsCount, null, 2)}`);
    logger.log(`areasCount: ${JSON.stringify(areasCount, null, 2)}`);
  } catch (err) {
    logger.error(`Failed to check subscriptions areas: ${getErrorMessage(err)}`);
  } finally {
    await client.close();
    logger.log('Disconnected from MongoDB.');
  }
}

main().catch((err) => logger.error(getErrorMessage(err)));
