import "server-only";
import type { Db } from "mongodb";
import { uniqueFunds } from "@/analytics/portfolio";
import { saveStockList, type FundData, type RefreshRun, type StoredStockList } from "@/db/fundData";
import { savedSchemes } from "@/db/schemes";
import { latestSnapshot, type SnapshotHolding } from "@/db/snapshots";
import { ImportError } from "@/importers/readSheet";
import { findStockList, readBook } from "@/importers/stockLists";
import { BHARAT_STOCK, bharatStockKey, bharatStockLoader } from "@/sources/bharatStock";
import { get, type SourceOptions } from "@/sources/http";
import { siteFor } from "@/sources/stockLists";
import { localDate } from "./dataStatus";

export const STOCK_LISTS = "Stock lists";

type Fund = Pick<SnapshotHolding, "schemeCode" | "fundName" | "fundHouse" | "category">;
type Funds = Map<string, FundData>;

/** Debt and gold funds, and funds that only hold other funds, have no shares to compare. */
export const holdsShares = ({ category, fundName }: { category: string; fundName: string }) =>
  !/debt|income|gilt|liquid|gold|silver|\bfofs?\b|fund of funds/i.test(category) &&
  !/\b(gold|silver|liquid|g-?sec|sdl|gilt|bond)\b/i.test(fundName); // "Other ETFs" and "Index Funds" hold these too

const PUBLISHED_BY_DAY = 10; // the rules give fund houses ten days after a month ends

/** The last day of the newest month whose lists should be out by now. */
export function neededMonth(now = new Date()): string {
  const monthsBack = now.getDate() > PUBLISHED_BY_DAY ? 0 : 1;
  return new Date(Date.UTC(now.getFullYear(), now.getMonth() - monthsBack, 0)).toISOString().slice(0, 10);
}

const isCurrent = (fund: FundData | undefined, now: Date) =>
  (fund?.stockList?.asOf ?? "") >= neededMonth(now).slice(0, 7);

/** BharatStock has the lists of fund houses whose own sites block downloads, once you add a key. */
const usesBharatStock = (fundHouse: string) => !siteFor(fundHouse).findFile && bharatStockKey() !== null;
const isAutomatic = (fundHouse: string) => Boolean(siteFor(fundHouse).findFile) || usesBharatStock(fundHouse);

/** Funds you have to fetch a file for, because their site blocks downloads or the last one failed. */
export function fundsNeedingFile(holdings: Fund[], funds: Funds, run: RefreshRun | null, now = new Date()) {
  return uniqueFunds(holdings).flatMap(({ schemeCode, fundName, fundHouse, category }) => {
    if (!holdsShares({ category, fundName }) || isCurrent(funds.get(schemeCode), now)) return [];
    const { page } = siteFor(fundHouse);
    const failure = run?.problems.find((problem) => problem.source === STOCK_LISTS && problem.fund === fundName);
    if (isAutomatic(fundHouse) && !failure) return [];
    return [{ schemeCode, fundName, fundHouse, page, month: neededMonth(now), problem: failure?.message ?? null }];
  });
}

/** The stock list line of the Data page, in the same shape as the others from dataStatus. */
export function stockListStatus(holdings: Fund[], funds: Funds, run: RefreshRun | null, now = new Date()) {
  const compared = uniqueFunds(holdings).filter((fund) => holdsShares(fund));
  const dates = compared.flatMap(({ schemeCode }) => funds.get(schemeCode)?.stockList?.asOf ?? []);
  const outdated = compared.filter(({ schemeCode }) => !isCurrent(funds.get(schemeCode), now)).length;
  const needed = fundsNeedingFile(holdings, funds, run, now).length;

  let status = "Up to date";
  if (needed > 0) status = needed === 1 ? "1 needs a file" : `${needed} need a file`;
  else if (outdated > 0) status = run ? "Refresh due" : "Not refreshed yet";
  return {
    data: STOCK_LISTS,
    source: compared.some((fund) => usesBharatStock(fund.fundHouse))
      ? `Fund house websites, ${BHARAT_STOCK}`
      : "Fund house websites",
    covered: dates.length,
    total: compared.length,
    asOf: dates.sort()[0] ?? null,
    status,
    ok: status === "Up to date",
  };
}

export type LoadStockList = (fundName: string, fundHouse: string, month: string) => Promise<StoredStockList | null>;

/**
 * Gets stock lists from fund house websites, or BharatStock for those that block it. Many put every fund in one file, so each file is
 * downloaded and read once, however many funds need it. Null means the month isn't out yet.
 */
export function stockListLoader(options: SourceOptions = {}): LoadStockList {
  const books = new Map<string, Promise<string[][][]>>();
  const key = bharatStockKey();
  const fromBharatStock = key ? bharatStockLoader(key, options) : null;
  return async (fundName, fundHouse, month) => {
    if (usesBharatStock(fundHouse)) return fromBharatStock?.(fundName, fundHouse, month) ?? null;
    const url = await siteFor(fundHouse).findFile?.(fundName, month, options);
    if (!url) return null;
    if (!books.has(url)) books.set(url, download(url, options));
    const list = findStockList(await books.get(url)!, fundName);
    if (!list) throw new Error(`${fundName} is not in the file from ${new URL(url).host}`);
    return { ...list, source: url };
  };
}

async function download(url: string, options: SourceOptions): Promise<string[][][]> {
  const read = async (response: Response) => new Uint8Array(await response.arrayBuffer());
  const bytes = await get(url, read, { ...options, tries: 2, timeoutMs: 45_000 });
  if (!bytes) throw new Error(`The file is no longer on ${new URL(url).host}`);
  return readBook(new URL(url).pathname, bytes);
}

type UpdateDeps = {
  db: Db;
  holdings: Fund[];
  /** Official names by scheme code. Fund houses use these, and not always what your file says. */
  names: Map<string, string>;
  funds: Funds;
  load: LoadStockList;
  report: (source: string, fund: string | null, error: unknown) => void;
  now: Date;
};

/** Downloads the lists that are out of date. Fund houses are separate sites, so they go side by side. */
export async function updateStockLists({ db, holdings, names, funds, load, report, now }: UpdateDeps): Promise<void> {
  const month = neededMonth(now);
  const wanted = uniqueFunds(holdings).filter(
    (fund) => holdsShares(fund) && isAutomatic(fund.fundHouse) && !isCurrent(funds.get(fund.schemeCode), now),
  );
  await Promise.all(
    [...Map.groupBy(wanted, (fund) => fund.fundHouse).values()].map(async (sameHouse) => {
      for (const { schemeCode, fundName, fundHouse } of sameHouse) {
        try {
          const list = await load(names.get(schemeCode) ?? fundName, fundHouse, month);
          if (!list)
            throw new Error(
              usesBharatStock(fundHouse)
                ? `${BHARAT_STOCK} has no ${month.slice(0, 7)} list yet`
                : `${fundHouse} has no file for ${month.slice(0, 7)} on its site yet`,
            );
          if (list.asOf.slice(0, 7) !== month.slice(0, 7))
            throw new Error(`The file is from ${list.asOf}, not ${month}`);
          await saveStockList(db, schemeCode, list);
        } catch (error) {
          report(STOCK_LISTS, fundName, error);
        }
      }
    }),
  );
}

/** Reads a file you downloaded yourself, and saves the list of each of your funds in it. */
export async function importStockLists(
  file: { name: string; bytes: Uint8Array },
  { db, now = new Date() }: { db: Db; now?: Date },
): Promise<{ saved: string[]; asOf: string }> {
  const [snapshot, schemes] = await Promise.all([latestSnapshot(db), savedSchemes(db)]);
  const names = new Map(schemes.map((scheme) => [scheme.schemeCode, scheme.name]));
  const grids = await readBook(file.name, file.bytes);

  const saved: string[] = [];
  let asOf = "";
  let problem: ImportError | null = null;
  for (const { schemeCode, fundName, category } of uniqueFunds(snapshot?.holdings ?? [])) {
    if (!holdsShares({ category, fundName })) continue;
    try {
      const list = findStockList(grids, names.get(schemeCode) ?? fundName);
      if (!list) continue;
      if (list.asOf > localDate(now)) throw new ImportError(`This file is dated ${list.asOf}, which is in the future.`);
      if (!(await saveStockList(db, schemeCode, { ...list, source: file.name }))) {
        throw new ImportError(`This file is from ${list.asOf}. You already have a newer list for ${fundName}.`);
      }
      saved.push(fundName);
      asOf = list.asOf;
    } catch (error) {
      if (!(error instanceof ImportError)) throw error;
      problem ??= error;
    }
  }
  if (saved.length > 0) return { saved, asOf };
  throw (
    problem ??
    new ImportError("None of your funds are in this file. Check that it is the monthly portfolio of the right fund.")
  );
}
