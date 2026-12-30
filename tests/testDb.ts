import { MongoClient, type Db } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";

/** A throwaway MongoDB for one test file, emptied before each test. Never your real database. */
export function setupTestDb(): { readonly db: Db } {
  let server: MongoMemoryServer;
  let client: MongoClient;
  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    client = await new MongoClient(server.getUri()).connect();
  }, 180_000); // the first run ever downloads MongoDB
  beforeEach(() => client.db("test").dropDatabase());
  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });
  return {
    get db() {
      return client.db("test");
    },
  };
}
