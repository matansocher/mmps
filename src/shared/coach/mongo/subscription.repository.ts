import { InsertOneResult } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { Subscription, SubscriptionFollows } from '../types';
import { DB_NAME } from './constants';

const getCollection = () => getMongoCollection<Subscription>(DB_NAME, 'Subscription');

export async function getActiveSubscriptions(): Promise<Subscription[]> {
  const subscriptionCollection = getCollection();
  const filter = { isActive: true };
  return subscriptionCollection.find(filter).toArray();
}

export async function getSubscription(chatId: number): Promise<Subscription | null> {
  const subscriptionCollection = getCollection();
  const filter = { chatId };
  return subscriptionCollection.findOne(filter);
}

export async function addSubscription(chatId: number): Promise<InsertOneResult<Subscription>> {
  const subscriptionCollection = getCollection();
  const subscription = {
    chatId,
    isActive: true,
    createdAt: new Date(),
  } as Subscription;
  return subscriptionCollection.insertOne(subscription);
}

export async function updateSubscription(chatId: number, toUpdate: Partial<Subscription>): Promise<void> {
  const subscriptionCollection = getCollection();
  const filter = { chatId };
  const updateObj = { $set: toUpdate };
  await subscriptionCollection.updateOne(filter, updateObj);
}

// A user who never started the Coach bot is created inactive, so choosing follows doesn't start its messages.
export async function saveSubscriptionFollows(chatId: number, { customLeagues, customTeams }: SubscriptionFollows): Promise<void> {
  const subscriptionCollection = getCollection();
  const updateObj = { $set: { customLeagues, customTeams }, $setOnInsert: { isActive: false, createdAt: new Date() } };
  await subscriptionCollection.updateOne({ chatId }, updateObj, { upsert: true });
}
