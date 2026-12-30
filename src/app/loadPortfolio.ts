import "server-only";
import { MongoServerSelectionError } from "mongodb";
import { cache } from "react";
import { getDb } from "@/db/client";
import { latestSnapshot, type Snapshot } from "@/db/snapshots";

export const DATABASE_DOWN =
  "MongoDB is not running. Start it with: brew services start mongodb-community";

/**
 * The latest holdings, or a message to show if the database can't be reached. The menu and the page
 * both call this; cache() makes them share one read per request.
 */
export const loadPortfolio = cache(async (): Promise<{ snapshot: Snapshot | null; problem?: string }> => {
  try {
    return { snapshot: await latestSnapshot(await getDb()) };
  } catch (error) {
    if (!(error instanceof MongoServerSelectionError)) throw error;
    return { snapshot: null, problem: DATABASE_DOWN };
  }
});
