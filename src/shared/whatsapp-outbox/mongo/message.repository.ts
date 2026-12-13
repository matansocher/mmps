import { getMongoCollection } from '@core/mongo';
import type { WhatsAppDigestMessage } from '@services/whatsapp/types';
import { DB_NAME, MESSAGES_COLLECTION } from './constants';

type StoredMessage = WhatsAppDigestMessage & { readonly _id: string; readonly done: boolean };
export type MessageSearch = { readonly query?: string; readonly contactId?: string; readonly limit: number };

// Only messages the digest has not processed yet still have their text. Newest first.
export async function searchWhatsAppMessages({ query, contactId, limit }: MessageSearch): Promise<WhatsAppDigestMessage[]> {
  return getMongoCollection<StoredMessage>(DB_NAME, MESSAGES_COLLECTION)
    .find({
      done: false,
      ...(query && { text: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }),
      ...(contactId && { $or: [{ contactId }, { chatId: contactId }] }),
    })
    .sort({ sentAt: -1 })
    .limit(limit)
    .toArray();
}
