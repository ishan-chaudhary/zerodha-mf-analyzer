import "server-only";
import type { Db } from "mongodb";
import type { Price } from "@/analytics/returns";
import type { FundDetails } from "@/sources/fundDetails";

/** Public data about one fund. Nothing here says how much of it you own. */
export type FundData = {
  prices: Price[];
  details?: FundDetails;
  /** See Scheme. Missing until AMFI's list has been read. */
  isGrowth?: boolean;
  paysOut?: boolean;
  /** The last day in the price history. AMFI's own price in `prices` is often a few days newer. */
  historyTo?: string;
};

export type RefreshRun = {
  finishedAt: Date;
  problems: { source: string; fund: string | null; message: string }[];
};

type FundDoc = Partial<FundData> & { _id: string }; // the ID is the AMFI scheme code

const funds = (db: Db) => db.collection<FundDoc>("fundData");

export async function getFundData(db: Db, schemeCodes: string[]): Promise<Map<string, FundData>> {
  const docs = await funds(db).find({ _id: { $in: schemeCodes } }).toArray();
  return new Map(docs.map(({ _id, prices = [], ...rest }) => [_id, { prices, ...rest }]));
}

/** Adds prices to the ones already stored. New ones win for the same day, and none are removed. */
export async function addPrices(db: Db, schemeCode: string, prices: Price[]): Promise<void> {
  const saved = (await getFundData(db, [schemeCode])).get(schemeCode)?.prices ?? [];
  const byDate = new Map([...saved, ...prices].map((price) => [price.date, price.nav]));
  const merged = [...byDate].map(([date, nav]) => ({ date, nav })).sort((a, b) => a.date.localeCompare(b.date));
  await updateFund(db, schemeCode, { prices: merged });
}

export async function updateFund(db: Db, schemeCode: string, changes: Partial<FundData>): Promise<void> {
  await funds(db).updateOne({ _id: schemeCode }, { $set: changes }, { upsert: true });
}

export async function saveRefresh(db: Db, run: RefreshRun): Promise<void> {
  await db.collection<RefreshRun>("refreshRuns").insertOne({ ...run });
}

export async function latestRefresh(db: Db): Promise<RefreshRun | null> {
  const [run] = await db.collection<RefreshRun>("refreshRuns").find().sort({ finishedAt: -1 }).limit(1).toArray();
  return run ? { finishedAt: run.finishedAt, problems: run.problems } : null;
}
