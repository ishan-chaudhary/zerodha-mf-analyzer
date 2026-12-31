import { largestFall, volatility, yearlyReturn, type Price } from "@/analytics/returns";

const prices = (...pairs: [string, number][]): Price[] => pairs.map(([date, nav]) => ({ date, nav }));

/** One price a day, for as many days as there are values. */
const daily = (count: number, nav: (i: number) => number): Price[] =>
  Array.from({ length: count }, (_, i) => ({
    date: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10),
    nav: nav(i),
  }));

test("yearly return compounds: 100 to 121 in two years is 10% a year", () => {
  expect(yearlyReturn(prices(["2024-12-29", 100], ["2026-12-29", 121]), 2)).toBe(10);
});
test("one year is the plain change", () => {
  expect(yearlyReturn(prices(["2025-12-29", 100], ["2026-12-29", 92]), 1)).toBe(-8);
});
test("uses the last price on or before the start date, for weekends and holidays", () => {
  const p = prices(["2025-12-20", 50], ["2025-12-26", 100], ["2025-12-30", 999], ["2026-12-29", 110]);
  expect(yearlyReturn(p, 1)).toBe(10);
});
test("a fund that is too young, or has a hole in its prices, has no return", () => {
  expect(yearlyReturn(prices(["2024-01-01", 100], ["2026-12-29", 121]), 3)).toBeNull();
  expect(yearlyReturn(prices(["2025-06-01", 100], ["2026-12-29", 121]), 1)).toBeNull();
  expect(yearlyReturn([], 1)).toBeNull();
});
test("29 February steps back to a real date", () => {
  expect(yearlyReturn(prices(["2023-02-28", 100], ["2024-02-29", 110]), 1)).toBe(10);
});

test("a price that grows evenly has no volatility", () => {
  expect(volatility(daily(400, (i) => 100 * 1.001 ** i))).toBe(0);
});
test("volatility: moving 1% up and down each day is about 16% a year", () => {
  expect(volatility(daily(400, (i) => (i % 2 ? 101 : 100)))).toBeCloseTo(15.8, 0);
});
test("volatility needs a year of prices", () => {
  expect(volatility(daily(200, (i) => 100 + i))).toBeNull();
});

test("largest fall is from a peak to the lowest point after it", () => {
  const p = daily(400, (i) => (i < 100 ? 100 : i < 200 ? 120 : i < 300 ? 90 : 130));
  expect(largestFall(p)).toBe(-25);
});
test("a price that never fell has a fall of 0, and a young fund has none", () => {
  expect(largestFall(daily(400, (i) => 100 + i))).toBe(0);
  expect(largestFall(daily(10, () => 1))).toBeNull();
});
