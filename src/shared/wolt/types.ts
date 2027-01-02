import type { ObjectId } from 'mongodb';

export type WoltRestaurant = {
  readonly id: string;
  readonly name: string;
  readonly isOnline: boolean;
  readonly isMissing?: boolean; // seen lately, but absent from Wolt's latest list - always reported as not online
  readonly slug: string;
  readonly area: string;
  readonly photo?: string;
  readonly link: string;
  readonly tags?: ReadonlyArray<string>;
  readonly priceRange?: number; // 1-4
  readonly rating?: number; // 0-10
  readonly estimateMinutes?: number;
  readonly estimateRange?: string; // Format: "15-25" (minutes)
  readonly shortDescription?: string;
};

export type KnownRestaurant = {
  readonly restaurant: WoltRestaurant;
  readonly lastSeenAt: number; // when Wolt last listed it
};

export type Subscription = {
  readonly _id: ObjectId;
  readonly chatId: number;
  readonly restaurant: string;
  readonly restaurantId?: string; // Wolt venue id - missing on subscriptions created before it was stored
  readonly restaurantPhoto?: string | null;
  readonly isActive: boolean;
  readonly isSuccess: boolean;
  readonly finishedAt: Date;
  readonly createdAt: Date;
  readonly expiresAt?: Date | null; // missing or null on subscriptions created before extensions, which expire SUBSCRIPTION_EXPIRATION_HOURS after createdAt
};
