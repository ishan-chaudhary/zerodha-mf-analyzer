import "server-only";
import type { Db } from "mongodb";
import { fetchSchemes, type Scheme } from "@/sources/amfi";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

type SchemeListDoc = { _id: "amfi"; fetchedAt: Date; schemes: Scheme[] };

/** AMFI's fund list, downloaded at most once a day. If a download fails, the old copy is used. */
export async function getSchemes(
  db: Db,
  load: () => Promise<Scheme[]> = () => fetchSchemes(),
): Promise<Scheme[]> {
  const lists = db.collection<SchemeListDoc>("schemeLists");
  const saved = await lists.findOne({ _id: "amfi" });
  if (saved && Date.now() - saved.fetchedAt.getTime() < MAX_AGE_MS) return saved.schemes;

  try {
    const schemes = await load();
    await saveSchemes(db, schemes);
    return schemes;
  } catch (error) {
    if (!saved) throw error;
    console.warn("Using the saved AMFI list, because a new one could not be downloaded:", error);
    return saved.schemes;
  }
}

/** The stored list, however old. Empty when there is none. */
export async function savedSchemes(db: Db): Promise<Scheme[]> {
  const saved = await db.collection<SchemeListDoc>("schemeLists").findOne({ _id: "amfi" });
  return saved?.schemes ?? [];
}

export async function saveSchemes(db: Db, schemes: Scheme[]): Promise<void> {
  await db
    .collection<SchemeListDoc>("schemeLists")
    .updateOne({ _id: "amfi" }, { $set: { fetchedAt: new Date(), schemes } }, { upsert: true });
}
