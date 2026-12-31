import type { FundData } from "@/db/fundData";
import type { Market, MarketFund } from "@/db/market";
import { buildFacts } from "@/services/fundFacts";

const ELSS = "Equity Schemes - ELSS- Tax Saver Fund";
const inMarket = (schemeCode: string, year3: number, changes: Partial<MarketFund> = {}): MarketFund => ({
  schemeCode, name: `Fund ${schemeCode}`, category: ELSS, year1: 5, year3, year5: 12, cost: 0.9, costDate: "2026-11-30", ...changes,
});
const market: Market = {
  asOf: "2026-12-30",
  funds: [inMarket("1", 10), inMarket("2", 14), inMarket("3", 15), inMarket("4", 16), inMarket("147625", 13, { name: "Nifty 500 Index", category: "Index Funds - Equity Funds" })],
};
// 10% a year: 100 on the first day, 133.1 three years later.
const prices = [{ date: "2023-12-29", nav: 100 }, { date: "2025-12-30", nav: 121 }, { date: "2026-12-30", nav: 133.1 }];
const stocks = (weight: number) => ({ asOf: "2026-11-30", source: "x", stocks: [{ isin: "A", name: "Bank", weight }] });
const funds = new Map<string, FundData>([
  ["1", { prices, isGrowth: true, details: { expenseRatio: 1.18, expenseRatioDate: "2026-11-30", sizeCrore: 5 }, stockList: stocks(60) }],
  ["2", { prices: prices.slice(1), isGrowth: true, stockList: stocks(80) }],
]);
const holding = (schemeCode: string, currentValue: number, category = ELSS) => ({ schemeCode, fundName: `Fund ${schemeCode} Direct Plan`, category, currentValue });

const build = (changes = {}) => buildFacts({ holdings: [holding("1", 250), holding("2", 500), holding("1", 250)], funds, market, ...changes });

test("puts a fund's own figures beside similar funds and an index fund", () => {
  const [one] = build();
  expect(one).toMatchObject({
    schemeCode: "1", type: "equity", similarFunds: "ELSS funds", indexFund: "Nifty 500 Index",
    measures: {
      year1: { value: 10, similar: 5, indexFund: 5, asOf: "2026-12-30" },
      year3: { value: 10, similar: 15, indexFund: 13, asOf: "2026-12-30" },
      cost: { value: 1.18, similar: 0.9, asOf: "2026-11-30" },
      share: { value: 50 },
    },
  });
});

test("has one entry per fund, with overlaps both ways", () => {
  const facts = build();
  expect(facts.map((f) => f.schemeCode)).toEqual(["1", "2"]);
  expect(facts[0].overlaps).toEqual([{ schemeCode: "2", name: "Fund 2 Direct Plan", percent: 60, asOf: "2026-11-30" }]);
  expect(facts[1].overlaps[0]).toMatchObject({ schemeCode: "1", percent: 60 });
});

test("a young fund has no 3 year figure, and says how old it is", () => {
  const two = build()[1];
  expect(two.measures.year3.value).toBeNull();
  expect(two.measures.history.value).toBe(1);
});

test("mentions the lock-in of tax saving funds", () => {
  expect(build()[0].notes.join()).toMatch(/3 years.*purchase dates/);
  expect(build({ holdings: [holding("1", 1, "Equity Schemes - Value Fund")] })[0].notes).toEqual([]);
});

test("leaves the comparison out when it is older than the fund's own prices", () => {
  const [one] = build({ market: { ...market, asOf: "2026-12-01" } });
  expect(one.measures.year3).toMatchObject({ value: 10, similar: null, indexFund: null });
  expect(one.notes.join()).toContain("refresh");
});

test("works without any market data", () => {
  expect(build({ market: null })[0]).toMatchObject({ type: "equity", similarFunds: null, measures: { year3: { value: 10, similar: null } } });
});

test("holds nothing about money", () => {
  const text = JSON.stringify(build({ holdings: [holding("1", 123456), holding("2", 654321)] }));
  expect(text).not.toMatch(/123456|654321|currentValue|quantity/);
});
