import ExcelJS from "exceljs";
import { getFundData, saveStockList, type FundData, type RefreshRun } from "@/db/fundData";
import { saveSnapshot, type SnapshotHolding } from "@/db/snapshots";
import type { StockList } from "@/importers/stockLists";
import { fundsNeedingFile, holdsShares, importStockLists, neededMonth, stockListLoader, stockListStatus } from "@/services/stockLists";
import { refresh, type RefreshDeps } from "@/services/refresh";
import { setupTestDb } from "../testDb";

const t = setupTestDb();
const NOW = new Date("2026-12-31T10:00:00");
const list = (asOf = "2026-11-30", weight = 50): StockList => ({ asOf, stocks: [{ isin: "INE040A01034", name: "Bank One", weight }] });
const stored = (asOf?: string): FundData => ({ prices: [], stockList: { ...list(asOf), source: "x" } });
const fund = (schemeCode: string, fundName: string, fundHouse: string, category = "Equity Schemes - Mid Cap Fund"): SnapshotHolding => ({
  schemeCode, fundName, fundHouse, category, isin: `ISIN${schemeCode}`,
  quantity: 1, averageCost: 1, lastPrice: 1, investedValue: 1, currentValue: 1,
});
const MID = fund("1", "HDFC Mid Cap Fund", "HDFC Mutual Fund");
const CONTRA = fund("2", "SBI Contra Fund", "SBI Mutual Fund");
const GOLD = fund("3", "SBI Gold Fund", "SBI Mutual Fund", "Other Scheme - FoF Domestic");
const run = (problems: RefreshRun["problems"] = []): RefreshRun => ({ finishedAt: NOW, problems });
const saved = async (code: string) => (await getFundData(t.db, [code])).get(code)?.stockList;

async function file(...funds: { name: string; asOf?: string; cash?: number }[]) {
  const book = new ExcelJS.Workbook();
  funds.forEach(({ name, asOf = "30 November 2026", cash = 40 }, i) =>
    book.addWorksheet(`S${i}`).addRows([
      [name], [`Portfolio as on ${asOf}`], ["Name", "ISIN", "% to NAV"], ["Bank One", "INE040A01034", 60], ["Cash", "", cash],
    ]),
  );
  return { name: "lists.xlsx", bytes: new Uint8Array(await book.xlsx.writeBuffer()) };
}

test("the needed month is the last one fund houses had time to publish", () => {
  expect(neededMonth(new Date("2026-12-31T10:00:00"))).toBe("2026-11-30");
  expect(neededMonth(new Date("2026-12-11T10:00:00"))).toBe("2026-11-30");
  expect(neededMonth(new Date("2026-12-10T10:00:00"))).toBe("2026-10-31"); // they have ten days
  expect(neededMonth(new Date("2027-01-05T10:00:00"))).toBe("2026-11-30");
  expect(neededMonth(new Date("2027-03-20T10:00:00"))).toBe("2027-02-28");
});

test("knows which kinds of fund hold shares", () => {
  for (const yes of ["Equity Schemes - ELSS- Tax Saver Fund", "Index Funds - Equity Funds", "Other Scheme - Index Funds", "Hybrid Schemes - Arbitrage Fund"])
    expect(holdsShares({ category: yes, fundName: "" })).toBe(true);
  for (const no of ["Income/Debt Oriented Schemes - Medium Term Fund", "Other Scheme - FoF Domestic", "Index Funds - Debt Funds", "Exchange Traded Funds (ETFs) - Gold ETF", "Fund of Funds Scheme (Domestic) - Fund of Funds Scheme (Domestic)"])
    expect(holdsShares({ category: no, fundName: "" })).toBe(false);
  expect(holdsShares({ category: "Other Scheme - Other  ETFs", fundName: "SBI Silver ETF" })).toBe(false);
});

test("asks for a file when a site blocks downloads, and only then", () => {
  const need = (funds: [string, FundData][], problems?: RefreshRun["problems"]) =>
    fundsNeedingFile([MID, CONTRA, GOLD], new Map(funds), run(problems), NOW).map((f) => f.fundName);
  expect(need([])).toEqual(["HDFC Mid Cap Fund"]);
  expect(need([["1", stored("2026-11-30")]])).toEqual([]);
  expect(need([["1", stored("2026-10-31")]])).toEqual(["HDFC Mid Cap Fund"]);
  // SBI downloads by itself, so it only needs you when that failed.
  const failed = [{ source: "Stock lists", fund: "SBI Contra Fund", message: "layout changed" }];
  expect(need([["1", stored()]], failed)).toEqual(["SBI Contra Fund"]);
  expect(need([["1", stored()], ["2", stored()]], failed)).toEqual([]);
});

describe("with a BharatStock key", () => {
  beforeEach(() => {
    vi.stubEnv("BHARATSTOCK_API_KEY", "test-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("asks for a file only when the download failed", () => {
    const need = (problems?: RefreshRun["problems"]) => fundsNeedingFile([MID, CONTRA], new Map(), run(problems), NOW).map((f) => f.fundName);
    expect(need()).toEqual([]);
    expect(need([{ source: "Stock lists", fund: "HDFC Mid Cap Fund", message: "limit" }])).toEqual(["HDFC Mid Cap Fund"]);
  });

  test("the status row says to refresh, and names BharatStock only when one of your funds uses it", () => {
    const status = (funds: SnapshotHolding[]) => stockListStatus(funds, new Map(), run(), NOW);
    expect(status([MID, CONTRA])).toMatchObject({ status: "Refresh due", source: "Fund house websites, BharatStock" });
    expect(status([CONTRA]).source).toBe("Fund house websites");
  });

  test("refresh gets blocked fund houses there, and the others from their own sites", async () => {
    await saveSnapshot(t.db, { asOf: "2026-12-20", fileHash: "a", holdings: [MID, CONTRA, GOLD] });
    const loadStockList = vi.fn(async () => ({ ...list(), source: "x" }));
    await refresh({ db: t.db, now: NOW, loadSchemes: async () => [], loadPrices: async () => [], loadDetails: async () => null, wait: async () => {}, loadStockList });
    expect(loadStockList).toHaveBeenCalledTimes(2);

    const hosts = new Set<string>();
    const fetcher = (async (address: string) => {
      hosts.add(new URL(address).host);
      return new Response("", { status: 500 });
    }) as typeof fetch;
    const load = stockListLoader({ fetcher, wait: async () => {} });
    await expect(load("HDFC Mid Cap Fund", "HDFC Mutual Fund", "2026-11-30")).rejects.toThrow();
    expect([...hosts]).toEqual(["bharatstockapi.com"]);
    hosts.clear();
    await expect(load("SBI Contra Fund", "SBI Mutual Fund", "2026-11-30")).rejects.toThrow();
    expect([...hosts]).toEqual(["www.sbimf.com"]);
  });
});

test("says which page and month", () => {
  expect(fundsNeedingFile([MID], new Map(), null, NOW)[0]).toMatchObject({
    month: "2026-11-30", page: expect.stringContaining("hdfcfund.com"),
  });
});

test("the status row counts only funds that hold shares", () => {
  const status = (funds: [string, FundData][], r: RefreshRun | null = run()) => {
    const { covered, total, asOf, status, ok } = stockListStatus([MID, CONTRA, GOLD], new Map(funds), r, NOW);
    return [covered, total, asOf, status, ok];
  };
  expect(status([["1", stored()], ["2", stored()]])).toEqual([2, 2, "2026-11-30", "Up to date", true]);
  expect(status([["2", stored()]])).toEqual([1, 2, "2026-11-30", "1 needs a file", false]);
  expect(status([["1", stored()]])).toEqual([1, 2, "2026-11-30", "Refresh due", false]);
  expect(status([["1", stored()]], null)).toEqual([1, 2, "2026-11-30", "Not refreshed yet", false]);
});

test("an older list never replaces a newer one", async () => {
  expect(await saveStockList(t.db, "1", { ...list("2026-11-30"), source: "a" })).toBe(true);
  expect(await saveStockList(t.db, "1", { ...list("2026-10-31"), source: "b" })).toBe(false);
  expect(await saveStockList(t.db, "1", { ...list("2026-11-30", 70), source: "c" })).toBe(true); // a corrected file
  expect(await saved("1")).toMatchObject({ asOf: "2026-11-30", source: "c" });
});

describe("refresh", () => {
  const deps = (loadStockList: RefreshDeps["loadStockList"]): RefreshDeps => ({
    db: t.db, now: NOW, loadSchemes: async () => [], loadPrices: async () => [], loadDetails: async () => null, wait: async () => {}, loadStockList,
  });
  beforeEach(() => saveSnapshot(t.db, { asOf: "2026-12-20", fileHash: "a", holdings: [MID, CONTRA, GOLD] }));

  test("downloads lists only where that works, and only when needed", async () => {
    const load = vi.fn(async () => ({ ...list(), source: "https://sbi" }));
    expect((await refresh(deps(load))).problems).toEqual([]);
    expect(load.mock.calls).toEqual([["SBI Contra Fund", "SBI Mutual Fund", "2026-11-30"]]);
    expect(await saved("2")).toMatchObject({ asOf: "2026-11-30", source: "https://sbi" });
    await refresh(deps(load));
    expect(load).toHaveBeenCalledTimes(1);
  });

  test("a failure, a missing file or the wrong month keeps the old list and is reported", async () => {
    await saveStockList(t.db, "2", { ...list("2026-10-31"), source: "old" });
    for (const load of [
      async () => { throw new Error("weights add up to 40%"); },
      async () => null,
      async () => ({ ...list("2026-10-31", 1), source: "new" }),
      async () => ({ ...list("2027-11-30", 1), source: "new" }),
    ]) {
      const { problems } = await refresh(deps(load));
      expect(problems).toMatchObject([{ source: "Stock lists", fund: "SBI Contra Fund" }]);
      expect(await saved("2")).toMatchObject({ asOf: "2026-10-31", source: "old" });
    }
  });
});

test("funds in the same file share one download", async () => {
  const { bytes } = await file({ name: "SBI Contra Fund" }, { name: "SBI Mid Cap Fund" });
  const url = "https://www.sbimf.com/docs/all-schemes-monthly-portfolio---as-on-30th-november-2026.xlsx";
  const asked: string[] = [];
  const fetcher = (async (address: string) => {
    asked.push(address);
    return address === url ? new Response(bytes) : new Response(`<a href="${url}">x</a>`);
  }) as typeof fetch;
  const load = stockListLoader({ fetcher, wait: async () => {} });
  const lists = await Promise.all(["SBI Contra Fund", "SBI Mid Cap Fund"].map((name) => load(name, "SBI Mutual Fund", "2026-11-30")));
  expect(lists.map((l) => l?.stocks.length)).toEqual([1, 1]);
  expect(asked.filter((address) => address === url)).toHaveLength(1);
  await expect(load("SBI Other Fund", "SBI Mutual Fund", "2026-11-30")).rejects.toThrow("not in");
});

describe("upload", () => {
  beforeEach(() => saveSnapshot(t.db, { asOf: "2026-12-20", fileHash: "a", holdings: [MID, CONTRA, GOLD] }));
  const upload = async (...funds: Parameters<typeof file>) => importStockLists(await file(...funds), { db: t.db, now: NOW });

  test("saves every one of your funds found in the file", async () => {
    expect(await upload({ name: "HDFC Mid Cap Fund" }, { name: "SBI Contra Fund" }, { name: "Someone Else's Fund" })).toEqual({
      saved: ["HDFC Mid Cap Fund", "SBI Contra Fund"], asOf: "2026-11-30",
    });
    expect((await saved("1"))?.source).toBe("lists.xlsx");
  });
  test("rejects a file without your funds, with bad weights, too old or from the future", async () => {
    await expect(upload({ name: "Someone Else's Fund" })).rejects.toThrow("None of your funds");
    await expect(upload({ name: "HDFC Mid Cap Fund", cash: 5 })).rejects.toThrow("add up to 65%");
    await expect(upload({ name: "HDFC Mid Cap Fund", asOf: "30 November 2027" })).rejects.toThrow("future");
    await saveStockList(t.db, "1", { ...list(), source: "a" });
    await expect(upload({ name: "HDFC Mid Cap Fund", asOf: "31 October 2026" })).rejects.toThrow("already have");
    expect((await saved("1"))?.source).toBe("a");
  });
});
