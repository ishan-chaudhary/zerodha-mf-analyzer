import "server-only";
import { MongoClient, type Db } from "mongodb";

const DEFAULT_URI = "mongodb://127.0.0.1:27017/personal-finance";

// `next dev` reloads this file on every edit. Keeping the client on globalThis stops each reload
// from opening another connection.
const store = globalThis as { mongoClient?: MongoClient };

export async function getDb(): Promise<Db> {
  store.mongoClient ??= new MongoClient(process.env.MONGODB_URI || DEFAULT_URI, {
    serverSelectionTimeoutMS: 3000, // fail fast when MongoDB isn't running
  });
  await store.mongoClient.connect(); // does nothing when already connected
  return store.mongoClient.db(); // the database named in the URI
}

/** Lets a command-line script end. The app itself never calls this. */
export async function closeDb(): Promise<void> {
  await store.mongoClient?.close();
  store.mongoClient = undefined;
}
