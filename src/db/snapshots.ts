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

/** What you held on one date. Each upload adds one, and its holdings are never changed. */
export type Snapshot = {
  id: string;
  /** YYYY-MM-DD */
  asOf: string;
  uploadedAt: Date;
  fileHash: string;
  holdings: SnapshotHolding[];
};

// schemeCodes is part of what makes an upload unique, so correcting a wrong fund choice counts as new.
type SnapshotDoc = Omit<Snapshot, "id"> & { schemeCodes: string };
const DUPLICATE_KEY = 11000;

export async function saveSnapshot(
  db: Db,
  snapshot: Omit<Snapshot, "id" | "uploadedAt">,
): Promise<{ id: string; alreadySaved: boolean }> {
  const snapshots = db.collection<SnapshotDoc>("snapshots");
  await snapshots.createIndex({ fileHash: 1, asOf: 1, schemeCodes: 1 }, { unique: true });
  const schemeCodes = snapshot.holdings.map((h) => h.schemeCode).join(",");
  const uploadedAt = new Date();
  try {
    const { insertedId } = await snapshots.insertOne({ ...snapshot, schemeCodes, uploadedAt });
    return { id: insertedId.toHexString(), alreadySaved: false };
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== DUPLICATE_KEY) throw error;
    // Same upload again: only note the new time, so the last one saved is the one shown.
    const { fileHash, asOf } = snapshot;
    const saved = await snapshots.findOneAndUpdate({ fileHash, asOf, schemeCodes }, { $set: { uploadedAt } });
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
  const { _id, asOf, uploadedAt, fileHash, holdings } = doc;
  return { id: _id.toHexString(), asOf, uploadedAt, fileHash, holdings };
}
