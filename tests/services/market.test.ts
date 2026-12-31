import { getMarket } from "@/db/market";
import { compareWithSimilar, marketStatus, updateMarket } from "@/services/market";
import type { Scheme } from "@/sources/amfi";
import { setupTestDb } from "../testDb";

const t = setupTestDb();
const scheme = (schemeCode: string, nav: number, changes: Partial<Scheme> = {}): Scheme => ({
  schemeCode, isin: "", name: `Fund ${schemeCode}`, plan: "direct", option: "Growth", isGrowth: true, paysOut: false,
  category: "Equity Schemes - Small Cap Fund", fundHouse: "", nav, navDate: "2026-12-30", ...changes,
});
const schemes = [
  scheme("1", 121), scheme("2", 144), scheme("3", 169), scheme("4", 196),
  scheme("147623", 110, { name: "Index", category: "Index Funds - Equity Funds" }),
  scheme("5", 500, { plan: "regular" }), scheme("6", 500, { isGrowth: false }), scheme("7", 500, { navDate: "2025-01-01" }),
];
const old = new Map(schemes.map((s) => [s.schemeCode, 100]));
const deps = {
  loadPastPrices: async (date: string) => ({ date, navs: old }),
  loadCosts: async () => new Map([["fund1", { cost: 0.5, date: "2026-11-30" }], ["fund2", { cost: 0.7, date: "2026-11-30" }], ["fund3", { cost: 0.9, date: "2026-11-30" }], ["fund4", { cost: 1.1, date: "2026-11-30" }]]),
  now: new Date("2026-12-31T10:00:00"),
};
const update = (changes = {}) => updateMarket({ db: t.db, schemes, report: vi.fn(), ...deps, ...changes });

test("stores returns and costs of current Direct Growth plans only", async () => {
  await update();
  const market = (await getMarket(t.db))!;
  expect(market.asOf).toBe("2026-12-30");
  expect(market.funds.map((f) => f.schemeCode)).toEqual(["1", "2", "3", "4", "147623"]);
  expect(market.funds[0]).toMatchObject({ year1: 21, cost: 0.5, costDate: "2026-11-30" });
});

test("compares a fund with the middle of the others, not itself, and with an index fund", async () => {
  await update();
  const market = (await getMarket(t.db))!;
  expect(compareWithSimilar(market, "1")).toMatchObject({
    label: "small cap funds", type: "equity",
    similar: { year1: { value: 69, count: 3 }, cost: { value: 0.9, count: 3 } },
    benchmark: { name: "Index", year1: 10, cost: null },
  });
  expect(compareWithSimilar(market, "nope")).toBeNull();
});

test("fewer than three others is no comparison", async () => {
  await update({ schemes: schemes.slice(0, 3) });
  expect(compareWithSimilar((await getMarket(t.db))!, "1")?.similar.year1).toEqual({ value: null, count: 2 });
});

test("downloads costs once a month, and keeps old ones when that fails", async () => {
  const loadCosts = vi.fn(deps.loadCosts);
  await update({ loadCosts });
  await update({ loadCosts });
  expect(loadCosts).toHaveBeenCalledTimes(1);
  expect(loadCosts).toHaveBeenCalledWith("2026-11");
  const report = vi.fn();
  await update({ report, now: new Date("2027-01-15T10:00:00"), loadCosts: async () => { throw new Error("down"); } });
  expect(report).toHaveBeenCalledTimes(1);
  expect((await getMarket(t.db))?.funds[0].cost).toBe(0.5);
});

test("keeps the last comparison when past prices can't be downloaded", async () => {
  await update();
  const report = vi.fn();
  await update({ report, loadPastPrices: async () => { throw new Error("down"); } });
  expect(report).toHaveBeenCalledWith("Similar funds", null, expect.any(Error));
  expect((await getMarket(t.db))?.funds[0].year1).toBe(21);
});

test("reports how many of your funds have a comparison", async () => {
  await update();
  const market = await getMarket(t.db);
  const now = new Date("2026-12-31T10:00:00");
  const run = { finishedAt: now, problems: [] };
  expect(marketStatus(["1", "2", "x"], market, run, now)).toMatchObject({ covered: 2, total: 3, asOf: "2026-12-30", ok: true });
  expect(marketStatus(["1"], null, null, now).status).toBe("Not refreshed yet");
  expect(marketStatus(["1"], market, { ...run, problems: [{ source: "Similar funds", fund: null, message: "" }] }, now).status).toBe("Last refresh failed");
});
