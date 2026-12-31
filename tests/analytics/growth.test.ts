import { growth, valueHoldings, type PricesByCode } from "@/analytics/growth";

const held = (schemeCode: string, quantity: number, lastPrice: number, investedValue: number) => ({
  schemeCode, quantity, lastPrice, investedValue, currentValue: Math.round(quantity * lastPrice * 100) / 100,
});
const first = { asOf: "2026-12-10", holdings: [held("1", 10, 100, 900), held("2", 5, 20, 80)] };
const prices: PricesByCode = new Map([
  ["1", [{ date: "2026-12-09", nav: 99 }, { date: "2026-12-10", nav: 101 }, { date: "2026-12-11", nav: 110 }, { date: "2026-12-14", nav: 120 }]],
  ["2", [{ date: "2026-12-11", nav: 21 }]],
]);

test("uses the newest price after the upload", () => {
  const { holdings, pricesFrom } = valueHoldings(first, prices);
  expect(holdings.map((h) => [h.lastPrice, h.currentValue, h.priceDate])).toEqual([
    [120, 1200, "2026-12-14"],
    [21, 105, "2026-12-11"],
  ]);
  expect(pricesFrom).toBe("2026-12-11"); // the oldest, so nothing looks fresher than it is
});

test("keeps the file's own values until a newer price arrives", () => {
  const upload = { ...first, asOf: "2026-12-14" };
  const { holdings, pricesFrom } = valueHoldings(upload, prices);
  expect(holdings[0]).toMatchObject({ lastPrice: 100, currentValue: 1000, priceDate: "2026-12-14" });
  expect(pricesFrom).toBe("2026-12-14");
  expect(valueHoldings(first, new Map()).holdings[1]).toMatchObject({ currentValue: 100 });
});

test("growth starts at the first upload and carries the last price forward", () => {
  expect(growth([first], prices)).toEqual([
    { date: "2026-12-10", invested: 980, worth: 1100 },
    { date: "2026-12-11", invested: 980, worth: 1205 },
    { date: "2026-12-14", invested: 980, worth: 1305 },
  ]);
});

test("each upload changes what is held from its date", () => {
  const second = { asOf: "2026-12-12", holdings: [held("1", 20, 111, 2000)] };
  expect(growth([second, first], prices)).toEqual([
    { date: "2026-12-10", invested: 980, worth: 1100 },
    { date: "2026-12-11", invested: 980, worth: 1205 },
    { date: "2026-12-12", invested: 2000, worth: 2220 },
    { date: "2026-12-14", invested: 2000, worth: 2400 },
  ]);
});

test("two uploads for one date: the later one in the list counts", () => {
  const fixed = { ...first, holdings: [held("1", 1, 100, 90)] };
  expect(growth([first, fixed], new Map())).toEqual([{ date: "2026-12-10", invested: 90, worth: 100 }]);
});

test("no uploads, no growth", () => {
  expect(growth([], prices)).toEqual([]);
});
