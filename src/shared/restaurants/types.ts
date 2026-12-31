import type { ObjectId } from 'mongodb';

export type RestaurantPlatform = 'tabit' | 'ontopo';

// Which restaurant the user means by a name, so it isn't searched for again.
export type SavedRestaurant = {
  readonly _id?: ObjectId;
  readonly name: string; // what the user calls it, normalized
  readonly title: string; // the restaurant's own name
  readonly platform: RestaurantPlatform;
  readonly restaurantId: string; // Tabit organization id or Ontopo page id
  readonly updatedAt: Date;
};

export type SaveRestaurantData = Pick<SavedRestaurant, 'title' | 'platform' | 'restaurantId'>;
