import "server-only";
import type { Db } from "mongodb";

/** Returns are percent a year, up to `asOf`. */
export type MarketFund = {
  schemeCode: string;
  name: string;
  category: string;
  year1: number | null;
  year3: number | null;
  year5: number | null;
  cost: number | null;
  costDate: string | null;
};

/** Every Direct Growth plan in India, to compare yours with. */
export type Market = { asOf: string; funds: MarketFund[] };

/** AMFI's cost file, downloaded once a month because it is slow. `costs` are [name, cost, date]. */
type SavedCosts = { month: string; costs: [string, number, string][] };

export const getMarket = (db: Db): Promise<Market | null> => read<Market>(db, "latest");
export const saveMarket = (db: Db, market: Market) => write(db, "latest", market);
export const getSavedCosts = (db: Db): Promise<SavedCosts | null> => read<SavedCosts>(db, "costs");
export const saveCosts = (db: Db, costs: SavedCosts) => write(db, "costs", costs);

async function read<T extends object>(db: Db, id: string): Promise<T | null> {
  const doc = await db.collection<{ _id: string; value: T }>("market").findOne({ _id: id });
  return (doc?.value as T | undefined) ?? null;
}

async function write<T extends object>(db: Db, id: string, value: T): Promise<void> {
  await db
    .collection<{ _id: string; value: object }>("market")
    .updateOne({ _id: id }, { $set: { value } }, { upsert: true });
}
