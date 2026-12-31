import "server-only";
import type { Db } from "mongodb";
import type { Price } from "@/analytics/returns";
import { addPrices, getFundData, saveRefresh, updateFund, type RefreshRun } from "@/db/fundData";
import { savedSchemes, saveSchemes } from "@/db/schemes";
import { allSnapshots, type SnapshotHolding } from "@/db/snapshots";
import { fetchSchemes, type Scheme } from "@/sources/amfi";
import { fetchFundDetails, type FundDetails } from "@/sources/fundDetails";
import { SiteDownError, sleep } from "@/sources/http";
import { fetchPriceHistory } from "@/sources/priceHistory";
import { officialCosts, updateMarket, type MarketDeps } from "./market";
import { stockListLoader, updateStockLists, type LoadStockList } from "./stockLists";

export type RefreshDeps = MarketDeps & {
  db: Db;
  loadSchemes?: () => Promise<Scheme[]>;
  loadPrices?: (schemeCode: string) => Promise<Price[]>;
  loadDetails?: (isin: string) => Promise<FundDetails | null>;
  loadStockList?: LoadStockList;
  wait?: (ms: number) => Promise<void>;
  now?: Date;
};

const PAUSE_MS = 300; // between requests to the same site, to go easy on free services

/**
 * Downloads fresh public data for every fund you hold or have held. Whatever fails is noted, the
 * rest carries on, and stored data is only ever added to or replaced by something newer.
 */
export async function refresh({
  db,
  loadSchemes = () => fetchSchemes(),
  loadPrices = (schemeCode) => fetchPriceHistory(schemeCode),
  loadDetails = (isin) => fetchFundDetails(isin),
  loadStockList = stockListLoader(),
  loadPastPrices,
  loadCosts,
  wait = sleep,
  now = new Date(),
}: RefreshDeps): Promise<RefreshRun> {
  const uploads = await allSnapshots(db);
  // Sold funds are included, because the growth chart needs their prices.
  const everHeld = uniqueFunds(uploads.flatMap((upload) => upload.holdings));
  const heldNow = uniqueFunds(uploads.at(-1)?.holdings ?? []);
  const problems: RefreshRun["problems"] = [];

  function report(source: string, fund: string | null, error: unknown, note = "") {
    console.error(`${source}${fund ? ` for ${fund}` : ""} failed:`, error);
    const message = error instanceof Error ? error.message : String(error);
    problems.push({ source, fund, message: message + note });
  }

  /** Runs `work` for each fund in turn. Gives up when the site is down for two funds in a row. */
  async function forEachFund(source: string, funds: SnapshotHolding[], work: (fund: SnapshotHolding) => Promise<void>) {
    let down: { fund: string; error: unknown } | null = null;
    for (const [i, fund] of funds.entries()) {
      if (i > 0) await wait(PAUSE_MS);
      try {
        await work(fund);
      } catch (error) {
        if (down && error instanceof SiteDownError) {
          return report(source, null, error, `, so ${funds.length - i + 1} funds were not updated`);
        }
        if (error instanceof SiteDownError) {
          down = { fund: fund.fundName, error };
          continue;
        }
        report(source, fund.fundName, error);
      }
      if (down) report(source, down.fund, down.error); // the site is back, so it was only that fund
      down = null;
    }
    if (down) report(source, down.fund, down.error);
  }

  const schemes = await loadSchemes()
    .then(async (list) => {
      await saveSchemes(db, list);
      return list;
    })
    .catch((error) => {
      report("Fund list and prices", null, error);
      return savedSchemes(db); // older, but every price in it has its date
    });
  const byCode = new Map(schemes.map((scheme) => [scheme.schemeCode, scheme]));
  for (const { schemeCode } of everHeld) {
    const scheme = byCode.get(schemeCode);
    if (!scheme) continue;
    await addPrices(db, schemeCode, [{ date: scheme.navDate, nav: scheme.nav }]);
    await updateFund(db, schemeCode, { isGrowth: scheme.isGrowth, paysOut: scheme.paysOut });
  }

  // All different sites, so these can run side by side.
  await Promise.all([
    forEachFund("Price history", everHeld, async ({ schemeCode }) => {
      const prices = await loadPrices(schemeCode);
      await addPrices(db, schemeCode, prices);
      await updateFund(db, schemeCode, { historyTo: prices.at(-1)?.date });
    }),
    forEachFund("Costs and size", heldNow, async ({ schemeCode, isin }) => {
      const found = await loadDetails(isin);
      if (!found) return;
      const saved = (await getFundData(db, [schemeCode])).get(schemeCode)?.details;
      const cost = found.expenseRatio ? found : (saved ?? found); // the cost and its date stay together
      await updateFund(db, schemeCode, {
        details: {
          expenseRatio: cost.expenseRatio,
          expenseRatioDate: cost.expenseRatioDate,
          sizeCrore: found.sizeCrore ?? saved?.sizeCrore ?? null,
        },
      });
    }),
    updateStockLists({
      db,
      holdings: heldNow,
      names: new Map(schemes.map((scheme) => [scheme.schemeCode, scheme.name])),
      funds: await getFundData(db, heldNow.map((fund) => fund.schemeCode)),
      load: loadStockList,
      report,
      now,
    }),
    updateMarket({ db, schemes, report, now, loadPastPrices, loadCosts }),
  ]);

  // AMFI's cost is the official one, so it replaces the other site's. This comes last, because both
  // write to the same place.
  const official = await officialCosts(db);
  const saved = await getFundData(db, heldNow.map((fund) => fund.schemeCode));
  for (const { schemeCode } of heldNow) {
    const found = official.get(schemeCode);
    if (!found) continue;
    const sizeCrore = saved.get(schemeCode)?.details?.sizeCrore ?? null;
    await updateFund(db, schemeCode, { details: { expenseRatio: found.cost, expenseRatioDate: found.date, sizeCrore } });
  }

  const run = { finishedAt: new Date(), problems };
  await saveRefresh(db, run);
  return run;
}

const uniqueFunds = (holdings: SnapshotHolding[]) => [...new Map(holdings.map((h) => [h.schemeCode, h])).values()];
