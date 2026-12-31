import { fundStats } from "@/analytics/fundStats";

const prices = [{ date: "2023-12-29", nav: 100 }, { date: "2025-12-29", nav: 110 }, { date: "2026-12-29", nav: 133.1 }];

test("works out returns and risk for a Growth plan", () => {
  expect(fundStats({ prices, isGrowth: true })).toMatchObject({ year1: 21, year3: 10, year5: null, largestFall: 0, from: "2023-12-29", upTo: "2026-12-29" });
});
test("shows nothing for a dividend plan, or when the plan is not known", () => {
  const none = { year1: null, year3: null, year5: null, volatility: null, largestFall: null, from: null, upTo: null };
  expect(fundStats({ prices, isGrowth: false })).toEqual(none);
  expect(fundStats({ prices })).toEqual(none);
  expect(fundStats(undefined)).toEqual(none);
});
