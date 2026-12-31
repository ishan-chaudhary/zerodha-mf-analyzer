import { readFileSync } from "node:fs";
import { getFundData, latestRefresh } from "@/db/fundData";
import { saveSchemes } from "@/db/schemes";
import { saveSnapshot, type SnapshotHolding } from "@/db/snapshots";
import { refresh, type RefreshDeps } from "@/services/refresh";
import { parseNavAll } from "@/sources/amfi";
import { SiteDownError } from "@/sources/http";
import { setupTestDb } from "../testDb";

const t = setupTestDb();
const schemes = parseNavAll(readFileSync("tests/fixtures/navall.txt", "utf8"));
const FLEXI = "122639";
const GOLD = "119788";
const history = [{ date: "2026-12-23", nav: 90 }, { date: "2026-12-24", nav: 91 }];
const details = { expenseRatio: 0.68, expenseRatioDate: "2026-11-30", sizeCrore: 100 };

const fund = (schemeCode: string): SnapshotHolding => ({
  fundName: `Fund ${schemeCode}`, isin: `ISIN${schemeCode}`, schemeCode, category: "", fundHouse: "",
  quantity: 1, averageCost: 1, lastPrice: 1, investedValue: 1, currentValue: 1,
});
const deps = (changes: Partial<RefreshDeps> = {}): RefreshDeps => ({
  db: t.db,
  loadSchemes: async () => schemes,
  loadPrices: async () => history,
  loadDetails: async () => details,
  loadPastPrices: async (date) => ({ date, navs: new Map() }),
  loadCosts: async () => new Map(),
  wait: async () => {},
  ...changes,
});
const down = async () => {
  throw new Error("site is down");
};
const dates = async (code: string) => (await getFundData(t.db, [code])).get(code)?.prices.map((p) => p.date);

beforeEach(() => saveSnapshot(t.db, { asOf: "2026-12-20", fileHash: "a", holdings: [fund(FLEXI), fund(GOLD)] }));

test("stores history with AMFI's newer price on the end", async () => {
  const run = await refresh(deps());
  expect(run.problems).toEqual([]);
  expect((await getFundData(t.db, [FLEXI])).get(FLEXI)).toMatchObject({
    prices: [...history, { date: "2026-12-29", nav: 95.6164 }], details, isGrowth: true, historyTo: "2026-12-24",
  });
  expect((await latestRefresh(t.db))?.problems).toEqual([]);
});

test("a shorter reply later never removes old prices", async () => {
  await refresh(deps());
  await refresh(deps({ loadPrices: async () => [{ date: "2026-12-28", nav: 93 }] }));
  expect(await dates(FLEXI)).toEqual(["2026-12-23", "2026-12-24", "2026-12-28", "2026-12-29"]);
});

test("one fund failing leaves the rest updated, and is reported", async () => {
  const run = await refresh(deps({ loadPrices: async (code) => (code === GOLD ? down() : history) }));
  expect(run.problems).toEqual([{ source: "Price history", fund: `Fund ${GOLD}`, message: "site is down" }]);
  expect(await dates(FLEXI)).toHaveLength(3);
  expect(await dates(GOLD)).toEqual(["2026-12-29"]); // AMFI still had today's price
});

test("one site failing leaves the others updated and old data in place", async () => {
  await refresh(deps());
  const run = await refresh(deps({ loadSchemes: down, loadDetails: down }));
  expect(run.problems.map((p) => p.source)).toEqual(["Fund list and prices", "Costs and size", "Costs and size"]);
  expect((await getFundData(t.db, [FLEXI])).get(FLEXI)?.details).toEqual(details);
  expect(await dates(FLEXI)).toHaveLength(3);
});

test("a fund with no details listed keeps what it had", async () => {
  await refresh(deps());
  const run = await refresh(deps({ loadDetails: async () => null }));
  expect(run.problems).toEqual([]);
  expect((await getFundData(t.db, [FLEXI])).get(FLEXI)?.details).toEqual(details);
});

test("sold funds still get prices, for the growth chart, but no details", async () => {
  await saveSnapshot(t.db, { asOf: "2026-12-25", fileHash: "b", holdings: [fund(FLEXI)] });
  const loadPrices = vi.fn(async () => history);
  const loadDetails = vi.fn(async () => details);
  await refresh(deps({ loadPrices, loadDetails }));
  expect(loadPrices).toHaveBeenCalledTimes(2);
  expect(loadDetails).toHaveBeenCalledTimes(1);
});

test("a missing cost keeps the old cost and its date, and still updates the size", async () => {
  await refresh(deps());
  await refresh(deps({ loadDetails: async () => ({ expenseRatio: null, expenseRatioDate: null, sizeCrore: 200 }) }));
  expect((await getFundData(t.db, [FLEXI])).get(FLEXI)?.details).toEqual({ ...details, sizeCrore: 200 });
});

test("stops asking a site that is down after two funds", async () => {
  const codes = ["1", "2", "3", "4", "5"];
  await saveSnapshot(t.db, { asOf: "2026-12-26", fileHash: "c", holdings: codes.map(fund) });
  const loadPrices = vi.fn(async () => {
    throw new SiteDownError("api.mfapi.in did not answer");
  });
  const run = await refresh(deps({ loadPrices }));
  expect(loadPrices).toHaveBeenCalledTimes(2);
  expect(run.problems).toEqual([
    { source: "Price history", fund: null, message: "api.mfapi.in did not answer, so 7 funds were not updated" },
  ]);
});

test("when AMFI fails, the list saved at upload still says which plans are Growth", async () => {
  await saveSchemes(t.db, schemes);
  await refresh(deps({ loadSchemes: down }));
  expect((await getFundData(t.db, [FLEXI])).get(FLEXI)).toMatchObject({ isGrowth: true, paysOut: false });
});

test("AMFI's official cost replaces the other site's, and fills a gap", async () => {
  const cost = { cost: 0.71, date: "2026-11-30" };
  const names = schemes.filter((s) => [FLEXI, GOLD].includes(s.schemeCode)).map((s) => s.name.toLowerCase().replace(/[^a-z0-9]/g, ""));
  await refresh(deps({ loadCosts: async () => new Map(names.map((name) => [name, cost])), loadDetails: async (isin) => (isin.includes(GOLD) ? null : details) }));
  const funds = await getFundData(t.db, [FLEXI, GOLD]);
  expect(funds.get(FLEXI)?.details).toEqual({ expenseRatio: 0.71, expenseRatioDate: "2026-11-30", sizeCrore: 100 });
  expect(funds.get(GOLD)?.details).toEqual({ expenseRatio: 0.71, expenseRatioDate: "2026-11-30", sizeCrore: null });
});
