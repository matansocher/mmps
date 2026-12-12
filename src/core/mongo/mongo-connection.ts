import { Collection, Db, type Document, MongoClient } from 'mongodb';
import { env } from 'node:process';

const connections: Map<string, Db> = new Map();
const clients: Map<string, MongoClient> = new Map();
const pendingClients: Map<string, Promise<MongoClient>> = new Map();

async function getSharedClient(mongoUri: string): Promise<MongoClient> {
  const existingClient = clients.get(mongoUri);
  if (existingClient) return existingClient;

  const pendingClient = pendingClients.get(mongoUri);
  if (pendingClient) return pendingClient;

  const connection = (async () => {
    const client = new MongoClient(mongoUri);
    try {
      await client.connect();
      clients.set(mongoUri, client);
      return client;
    } catch (err) {
      await Promise.allSettled([client.close()]);
      throw err;
    }
  })();

  pendingClients.set(mongoUri, connection);
  try {
    return await connection;
  } finally {
    pendingClients.delete(mongoUri);
  }
}

export async function createMongoConnection(dbName: string): Promise<void> {
  if (connections.has(dbName)) return;

  const mongoUri = env.MONGO_DB_URL;
  if (!mongoUri) throw new Error('MONGO_DB_URL environment variable is not set');

  const client = await getSharedClient(mongoUri);
  connections.set(dbName, client.db(dbName));
}

export async function getMongoClient(): Promise<MongoClient> {
  const mongoUri = env.MONGO_DB_URL;
  if (!mongoUri) throw new Error('MONGO_DB_URL environment variable is not set');
  return getSharedClient(mongoUri);
}

export function getMongoCollection<T extends Document = Document>(dbName: string, collectionName: string): Collection<T> {
  const db = connections.get(dbName);
  if (!db) throw new Error(`No mongo connection for db '${dbName}' — call createMongoConnection('${dbName}') first`);
  return db.collection<T>(collectionName);
}

export function hasMongoConnection(dbName: string): boolean {
  return connections.has(dbName);
}

export async function closeMongoConnections(): Promise<void> {
  await Promise.allSettled(pendingClients.values());
  await Promise.allSettled([...clients.values()].map((client) => client.close()));
  clients.clear();
  connections.clear();
  pendingClients.clear();
}
