import { Binary, type Collection, type ObjectId } from 'mongodb';
import { getMongoCollection } from '@core/mongo';
import { STICKERS_COLLECTION, STICKERS_DB_NAME } from '../constants';
import type { StatCount, Sticker, StickerSummary } from '../types';

const WITHOUT_DATA = { projection: { data: 0 } } as const;

function getCollection(): Collection<Sticker> {
  return getMongoCollection<Sticker>(STICKERS_DB_NAME, STICKERS_COLLECTION);
}

// Indexes from when every sender had a private vault, and from the removed per-sender tagging window.
const LEGACY_INDEXES = ['owner_sha256', 'owner_tags', 'owner_message_ids', 'owner_last_received', 'last_received'];

export async function ensureStickerIndexes(): Promise<void> {
  const collection = getCollection();
  await collection.createIndexes([
    { key: { sha256: 1 }, name: 'sha256', unique: true },
    { key: { tags: 1 }, name: 'tags' },
    { key: { messageIds: 1 }, name: 'message_ids' },
  ]);
  await Promise.all(LEGACY_INDEXES.map((name) => collection.dropIndex(name).catch(() => undefined)));
}

export type CreateStickerData = Pick<Sticker, 'ownerPhone' | 'sha256' | 'mimeType' | 'animated'> & { readonly data: Buffer; readonly messageId: string };

export async function createSticker({ data, messageId, ...rest }: CreateStickerData): Promise<StickerSummary> {
  const now = new Date();
  const summary: Omit<StickerSummary, '_id'> = {
    ...rest,
    byteSize: data.length,
    tags: [],
    messageIds: [messageId],
    createdAt: now,
    updatedAt: now,
  };
  const { insertedId } = await getCollection().insertOne({ ...summary, data: new Binary(data) });
  return { ...summary, _id: insertedId };
}

export async function findStickerBySha(sha256: string): Promise<StickerSummary | null> {
  return getCollection().findOne({ sha256 }, WITHOUT_DATA);
}

export async function findStickerById(id: ObjectId): Promise<StickerSummary | null> {
  return getCollection().findOne({ _id: id }, WITHOUT_DATA);
}

// Atomically marks the owner's sticker as published; null if it's not theirs, already published or deleted.
export async function claimStickerPublish(id: ObjectId, ownerPhone: string): Promise<StickerSummary | null> {
  return getCollection().findOneAndUpdate({ _id: id, ownerPhone, publishedAt: { $exists: false } }, { $set: { publishedAt: new Date() } }, { returnDocument: 'after', ...WITHOUT_DATA });
}

export async function findStickerByMessageId(messageId: string): Promise<StickerSummary | null> {
  return getCollection().findOne({ messageIds: messageId }, WITHOUT_DATA);
}

// Records the re-sent copy so quote-replies to it work, and bumps it to the top of search results.
export async function markStickerReceived(id: ObjectId, messageId: string): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $addToSet: { messageIds: messageId }, $set: { updatedAt: new Date() } });
}

export async function addStickerMessageId(id: ObjectId, messageId: string): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $addToSet: { messageIds: messageId } });
}

export async function addStickerTags(id: ObjectId, tags: string[]): Promise<string[]> {
  const updated = await getCollection().findOneAndUpdate({ _id: id }, { $addToSet: { tags: { $each: tags } }, $set: { updatedAt: new Date() } }, { returnDocument: 'after', projection: { tags: 1 } });
  return updated?.tags ?? tags;
}

export async function removeStickerTags(id: ObjectId, tags: string[]): Promise<string[]> {
  const updated = await getCollection().findOneAndUpdate({ _id: id }, { $pull: { tags: { $in: tags } }, $set: { updatedAt: new Date() } }, { returnDocument: 'after', projection: { tags: 1 } });
  return updated?.tags ?? [];
}

export async function deleteSticker(id: ObjectId): Promise<void> {
  await getCollection().deleteOne({ _id: id });
}

// Only stickers tagged with every query word, most recently updated first.
export async function searchStickers(words: string[]): Promise<StickerSummary[]> {
  return getCollection()
    .find({ tags: { $all: words } }, WITHOUT_DATA)
    .sort({ updatedAt: -1 })
    .toArray();
}

// Keeps the order of ids; deleted stickers are skipped.
export async function findStickersByIds(ids: ObjectId[]): Promise<StickerSummary[]> {
  const found = await getCollection()
    .find({ _id: { $in: ids } }, WITHOUT_DATA)
    .toArray();
  return ids.map((id) => found.find((sticker) => sticker._id.equals(id))).filter((sticker) => sticker !== undefined);
}

export async function getStickerData(id: ObjectId): Promise<Buffer | null> {
  const sticker = await getCollection().findOne({ _id: id }, { projection: { data: 1 } });
  return sticker?.data ? Buffer.from(sticker.data.buffer) : null;
}

export async function setStickerMedia(id: ObjectId, mediaId: string): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $set: { mediaId, mediaUploadedAt: new Date() } });
}

// Also drops the cached Meta upload, since it holds the old bytes.
export async function replaceStickerData(id: ObjectId, data: Buffer): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $set: { data: new Binary(data), byteSize: data.length, updatedAt: new Date() }, $unset: { mediaId: '', mediaUploadedAt: '' } });
}

export async function getTopStickerTags(limit: number): Promise<StatCount[]> {
  return getCollection()
    .aggregate<StatCount>([
      { $unwind: '$tags' },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: limit },
      { $project: { _id: 0, value: '$_id', count: 1 } },
    ])
    .toArray();
}
