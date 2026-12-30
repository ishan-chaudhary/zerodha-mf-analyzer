import "server-only";
import { MongoServerError, type Db } from "mongodb";
import type { Holding } from "@/importers/holdings";

/** A holding matched to its official fund. */
export type SnapshotHolding = Holding & {
  isin: string;
  schemeCode: string;
  category: string;
  fundHouse: string;
};

/** What you held on one date. Each upload adds one, and none is ever changed. */
export type Snapshot = {
  id: string;
  /** YYYY-MM-DD */
  asOf: string;
  uploadedAt: Date;
  fileHash: string;
  holdings: SnapshotHolding[];
};

type SnapshotDoc = Omit<Snapshot, "id">;
const DUPLICATE_KEY = 11000;

export async function saveSnapshot(
  db: Db,
  snapshot: Omit<Snapshot, "id" | "uploadedAt">,
): Promise<{ id: string; alreadySaved: boolean }> {
  const snapshots = db.collection<SnapshotDoc>("snapshots");
  await snapshots.createIndex({ fileHash: 1, asOf: 1 }, { unique: true });
  try {
    const { insertedId } = await snapshots.insertOne({ ...snapshot, uploadedAt: new Date() });
    return { id: insertedId.toHexString(), alreadySaved: false };
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== DUPLICATE_KEY) throw error;
    const saved = await snapshots.findOne({ fileHash: snapshot.fileHash, asOf: snapshot.asOf });
    if (!saved) throw error;
    return { id: saved._id.toHexString(), alreadySaved: true };
  }
}

export async function latestSnapshot(db: Db): Promise<Snapshot | null> {
  const [doc] = await db
    .collection<SnapshotDoc>("snapshots")
    .find()
    .sort({ asOf: -1, uploadedAt: -1 })
    .limit(1)
    .toArray();
  if (!doc) return null;
  const { _id, ...snapshot } = doc;
  return { id: _id.toHexString(), ...snapshot };
}
