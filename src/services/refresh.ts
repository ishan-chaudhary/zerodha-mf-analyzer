import "server-only";
import type { Db } from "mongodb";
import type { Price } from "@/analytics/returns";
import { addPrices, saveRefresh, updateFund, type RefreshRun } from "@/db/fundData";
import { saveSchemes } from "@/db/schemes";
import { allSnapshots, type SnapshotHolding } from "@/db/snapshots";
import { fetchSchemes, type Scheme } from "@/sources/amfi";
import { fetchFundDetails, type FundDetails } from "@/sources/fundDetails";
import { sleep } from "@/sources/http";
import { fetchPriceHistory } from "@/sources/priceHistory";

export type RefreshDeps = {
  db: Db;
  loadSchemes?: () => Promise<Scheme[]>;
  loadPrices?: (schemeCode: string) => Promise<Price[]>;
  loadDetails?: (isin: string) => Promise<FundDetails | null>;
  wait?: (ms: number) => Promise<void>;
};

const PAUSE_MS = 300; // between requests to the same site, to go easy on free services

/**
 * Downloads fresh public data for every fund you hold or have held. Whatever fails is noted, the
 * rest carries on, and stored data is only ever added to or replaced by something newer.
 */
export async function refresh({
  db,
  loadSchemes = fetchSchemes,
  loadPrices = fetchPriceHistory,
  loadDetails = fetchFundDetails,
  wait = sleep,
}: RefreshDeps): Promise<RefreshRun> {
  const uploads = await allSnapshots(db);
  // Sold funds are included, because the growth chart needs their prices.
  const everHeld = uniqueFunds(uploads.flatMap((upload) => upload.holdings));
  const heldNow = uniqueFunds(uploads.at(-1)?.holdings ?? []);
  const problems: RefreshRun["problems"] = [];

  async function attempt(source: string, fund: string | null, work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      console.error(`${source}${fund ? ` for ${fund}` : ""} failed:`, error);
      problems.push({ source, fund, message: error instanceof Error ? error.message : String(error) });
    }
  }

  async function forEachFund(source: string, funds: SnapshotHolding[], work: (fund: SnapshotHolding) => Promise<void>) {
    for (const [i, fund] of funds.entries()) {
      if (i > 0) await wait(PAUSE_MS);
      await attempt(source, fund.fundName, () => work(fund));
    }
  }

  await attempt("Fund list and prices", null, async () => {
    const schemes = await loadSchemes();
    await saveSchemes(db, schemes);
    const byCode = new Map(schemes.map((scheme) => [scheme.schemeCode, scheme]));
    for (const { schemeCode } of everHeld) {
      const scheme = byCode.get(schemeCode);
      if (!scheme) continue;
      await addPrices(db, schemeCode, [{ date: scheme.navDate, nav: scheme.nav }]);
      await updateFund(db, schemeCode, { isGrowth: scheme.isGrowth });
    }
  });

  // Two different sites, so these can run side by side.
  await Promise.all([
    forEachFund("Price history", everHeld, async ({ schemeCode }) => {
      const prices = await loadPrices(schemeCode);
      await addPrices(db, schemeCode, prices);
      await updateFund(db, schemeCode, { historyTo: prices.at(-1)?.date });
    }),
    forEachFund("Costs and size", heldNow, async ({ schemeCode, isin }) => {
      const details = await loadDetails(isin);
      if (details) await updateFund(db, schemeCode, { details });
    }),
  ]);

  const run = { finishedAt: new Date(), problems };
  await saveRefresh(db, run);
  return run;
}

const uniqueFunds = (holdings: SnapshotHolding[]) => [...new Map(holdings.map((h) => [h.schemeCode, h])).values()];
