import "server-only";
import type { Db } from "mongodb";
import type { Entry } from "@/analytics/netWorth";

/** Somewhere you keep money, such as a pension or a bank deposit. */
export type Source = {
  id: string;
  name: string;
  /** Where you look up its value. Can be empty. */
  hint: string;
  /** The form no longer asks for it. Old checks still show it. */
  stopped: boolean;
  /** Its value is also on the Portfolio page, so the form can offer it. */
  isPortfolio: boolean;
};

/** Your net worth on one date. Checks from before this app have only a total: their entries are empty. */
export type Check = {
  /** YYYY-MM-DD */
  date: string;
  total: number;
  entries: Entry[];
};

// The ID of a source is its name in lower case, so the same name can't be added twice.
type SourceDoc = Omit<Source, "id"> & { _id: string; position: number };
type CheckDoc = Omit<Check, "date"> & { _id: string }; // the ID is the date

const sources = (db: Db) => db.collection<SourceDoc>("netWorthSources");
const checks = (db: Db) => db.collection<CheckDoc>("netWorthChecks");

/** In the order they were added, with the stopped ones. */
export async function allSources(db: Db): Promise<Source[]> {
  const docs = await sources(db).find().sort({ position: 1, _id: 1 }).toArray();
  return docs.map(({ _id, name, hint, stopped, isPortfolio }) => ({ id: _id, name, hint, stopped, isPortfolio }));
}

export async function saveSource(db: Db, { id, ...source }: Source): Promise<void> {
  const position = await sources(db).countDocuments();
  await sources(db).updateOne({ _id: id }, { $set: source, $setOnInsert: { position } }, { upsert: true });
}

/** Oldest first. */
export async function allChecks(db: Db): Promise<Check[]> {
  const docs = await checks(db).find().sort({ _id: 1 }).toArray();
  return docs.map(({ _id, total, entries }) => ({ date: _id, total, entries }));
}

/** Replaces the check of that date, if there is one. */
export async function saveCheck(db: Db, { date, total, entries }: Check): Promise<void> {
  await checks(db).replaceOne({ _id: date }, { total, entries }, { upsert: true });
}
