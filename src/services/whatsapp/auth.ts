import { BufferJSON, initAuthCreds, proto } from 'baileys';
import type { AuthenticationState, SignalDataTypeMap, UserFacingSocketConfig } from 'baileys';
import type { AnyBulkWriteOperation, ClientSession } from 'mongodb';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { env } from 'node:process';
import { createMongoConnection, getMongoClient, getMongoCollection } from '@core/mongo';

const SESSION = 'session';
const LEASE_MS = 90_000;
const discard = () => {};
export const WHATSAPP_SOCKET_OPTIONS = {
  logger: {
    level: 'silent',
    child() {
      return this;
    },
    trace: discard,
    debug: discard,
    info: discard,
    warn: discard,
    error: discard,
  },
  markOnlineOnConnect: false,
  syncFullHistory: false,
  shouldSyncHistoryMessage: () => false,
} satisfies Partial<UserFacingSocketConfig>;

type AuthRecord = {
  readonly _id: string;
  readonly data?: string;
  readonly ready?: boolean;
  readonly owner?: string;
  readonly until?: Date;
  readonly revision?: number;
};

export type WhatsAppAuth = {
  readonly state: AuthenticationState;
  readonly saveCreds: () => Promise<void>;
  readonly release: () => Promise<void>;
  readonly invalidate: () => Promise<void>;
};

function encryptionKey(): Buffer {
  const encoded = env.WHATSAPP_SESSION_ENCRYPTION_KEY ?? '';
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) throw new Error('WHATSAPP_SESSION_ENCRYPTION_KEY must be canonical base64 encoding of 32 bytes');
  return key;
}

function encrypt(key: Buffer, id: string, value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(id));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value, BufferJSON.replacer), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

function decrypt(key: Buffer, record: AuthRecord) {
  if (!record.data) throw new Error(`WhatsApp auth record ${record._id} has no data`);
  const data = Buffer.from(record.data, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAAD(Buffer.from(record._id));
  decipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8'), BufferJSON.reviver);
}

async function acquire(pairing: boolean, onLeaseLost: () => void) {
  const key = encryptionKey();
  await createMongoConnection('Chatbot');
  const records = getMongoCollection<AuthRecord>('Chatbot', 'whatsapp_auth');
  const owner = randomUUID();
  if (pairing) await records.updateOne({ _id: SESSION }, { $setOnInsert: { ready: false } }, { upsert: true });
  const started = Date.now();
  const extend = [{ $set: { owner, until: { $add: ['$$NOW', LEASE_MS] } } }];
  const record = await records.findOneAndUpdate({ _id: SESSION, ready: !pairing, $expr: { $lte: [{ $ifNull: ['$until', new Date(0)] }, '$$NOW'] } }, extend, { returnDocument: 'after' });
  if (!record) return null;

  const owned = { _id: SESSION, owner, $expr: { $gt: ['$until', '$$NOW'] } };
  let lost = false;
  let finishing = false;
  let stopped = false;
  let pending = Promise.resolve();
  let timer: ReturnType<typeof setTimeout>;
  let deadline: ReturnType<typeof setTimeout>;
  function lose() {
    if (lost || stopped) return;
    lost = true;
    clearTimeout(timer);
    clearTimeout(deadline);
    onLeaseLost();
  }
  function scheduleRenewal(since: number) {
    const remaining = since + LEASE_MS - Date.now();
    if (remaining <= LEASE_MS / 3) return lose();
    clearTimeout(deadline);
    deadline = setTimeout(lose, remaining - LEASE_MS / 3).unref();
    timer = setTimeout(async () => {
      const sent = Date.now();
      try {
        const result = await records.updateOne(owned, extend);
        if (stopped || lost) return;
        if (!result.matchedCount) return lose();
        scheduleRenewal(sent);
      } catch {
        lose();
      }
    }, LEASE_MS / 3).unref();
  }
  function check() {
    if (lost || stopped) throw new Error('WhatsApp auth lease lost');
  }
  // Queue writes in event order and keep failures sticky even when the socket emits without awaiting.
  function enqueue(write: () => Promise<void>): Promise<void> {
    if (finishing || stopped || lost) return Promise.reject(new Error('WhatsApp auth closed'));
    const previous = pending;
    const next = (async () => {
      await previous;
      check();
      await write();
    })();
    pending = next.catch(lose);
    return next;
  }
  // A write to the lease row in the same transaction fences key writes from an old socket.
  async function withKeys(write: (session: ClientSession) => Promise<void>) {
    const client = await getMongoClient();
    await client.withSession(async (session) => {
      await session.withTransaction(async () => {
        const result = await records.updateOne(owned, { $inc: { revision: 1 } }, { session });
        if (!result.matchedCount) throw new Error('WhatsApp auth lease lost');
        await write(session);
      });
    });
  }
  const keyId = (category: string, id: string) =>
    createHmac('sha256', key)
      .update(JSON.stringify([category, id]))
      .digest('hex');
  scheduleRenewal(started);
  async function finish(action: 'release' | 'invalidate' | 'publish') {
    if (stopped && action === 'release') return;
    finishing = true;
    try {
      await pending;
      if (action === 'publish') check();
      const unset = { owner: '', until: '' } as const;
      if (action === 'invalidate') {
        await withKeys(async (session) => {
          await records.deleteMany({ _id: { $ne: SESSION } }, { session });
          await records.updateOne({ _id: SESSION }, { $unset: { ...unset, data: '' }, $set: { ready: false } }, { session });
        });
        return;
      }
      const update = action === 'publish' ? { $unset: unset, $set: { ready: true } } : { $unset: unset };
      const result = await records.updateOne(owned, update);
      if (!result.matchedCount && action !== 'release') throw new Error('WhatsApp auth lease lost');
    } finally {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(deadline);
    }
  }
  try {
    check();
    if (pairing)
      await withKeys(async (session) => {
        await records.deleteMany({ _id: { $ne: SESSION } }, { session });
      });
    const state: AuthenticationState = {
      creds: pairing ? initAuthCreds() : decrypt(key, record),
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(category: T, ids: string[]) => {
          await pending;
          check();
          const names = new Map(ids.map((id) => [keyId(category, id), id]));
          const found = await records.find({ _id: { $in: [...names.keys()] } }).toArray();
          check();
          const values: Record<string, SignalDataTypeMap[T]> = Object.create(null);
          for (const entry of found) {
            const name = names.get(entry._id);
            if (name === undefined) continue;
            const value = decrypt(key, entry);
            values[name] = category === 'app-state-sync-key' ? proto.Message.AppStateSyncKeyData.fromObject(value) : value;
          }
          return values;
        },
        set: async (data) => {
          const ops: AnyBulkWriteOperation<AuthRecord>[] = [];
          for (const [category, entries] of Object.entries(data)) {
            for (const [id, value] of Object.entries(entries)) {
              const _id = keyId(category, id);
              ops.push(value == null ? { deleteOne: { filter: { _id } } } : { updateOne: { filter: { _id }, update: { $set: { data: encrypt(key, _id, value) } }, upsert: true } });
            }
          }
          if (ops.length)
            await enqueue(async () =>
              withKeys(async (session) => {
                await records.bulkWrite(ops, { session });
              }),
            );
        },
      },
    };
    check();
    const saveCreds = async () => {
      const data = encrypt(key, SESSION, state.creds);
      await enqueue(async () => {
        const result = await records.updateOne(owned, { $set: { data } });
        if (!result.matchedCount) throw new Error('WhatsApp auth lease lost');
      });
    };
    return {
      state,
      saveCreds,
      release: () => finish('release'),
      invalidate: () => finish('invalidate'),
      publish: async () => {
        await saveCreds();
        await finish('publish');
      },
    };
  } catch (err) {
    await finish('release');
    throw err;
  }
}

export async function loadReadyWhatsAppAuth(onLeaseLost: () => void): Promise<WhatsAppAuth | null> {
  return acquire(false, onLeaseLost);
}

export async function acquireWhatsAppPairingAuth(onLeaseLost: () => void) {
  const auth = await acquire(true, onLeaseLost);
  if (!auth) throw new Error('WhatsApp session already paired or in use');
  return auth;
}
