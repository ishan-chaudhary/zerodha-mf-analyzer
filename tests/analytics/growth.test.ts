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
  const holdings = valueHoldings(first, prices);
  expect(holdings.map((h) => [h.lastPrice, h.currentValue, h.priceDate])).toEqual([
    [120, 1200, "2026-12-14"],
    [21, 105, "2026-12-11"],
  ]);
});

test("keeps the file's own values until a newer price arrives", () => {
  const upload = { ...first, asOf: "2026-12-14" };
  const old = new Map([["1", [{ date: "2026-12-09", nav: 99 }, { date: "2026-12-10", nav: 101 }]]]);
  expect(valueHoldings(upload, old)[0]).toMatchObject({ lastPrice: 100, currentValue: 1000, priceDate: "2026-12-14", fromFile: true });
  expect(valueHoldings(first, new Map())[1]).toMatchObject({ currentValue: 100 });
});

test("growth starts at the first upload and carries the last price forward", () => {
  expect(growth([first], prices)).toEqual([
    { date: "2026-12-10", invested: 980, worth: 1110 },
    { date: "2026-12-11", invested: 980, worth: 1205 },
    { date: "2026-12-14", invested: 980, worth: 1305 },
  ]);
});

test("each upload changes what is held from its date", () => {
  const second = { asOf: "2026-12-12", holdings: [held("1", 20, 111, 2000)] };
  expect(growth([second, first], prices)).toEqual([
    { date: "2026-12-10", invested: 980, worth: 1110 },
    { date: "2026-12-11", invested: 980, worth: 1205 },
    { date: "2026-12-12", invested: 2000, worth: 2200 },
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

describe("a file exported today with yesterday's price", () => {
  // The file says 95.6164, which AMFI published for 29 Dec. The upload is dated 31 Dec.
  const upload = { asOf: "2026-12-31", holdings: [held("1", 1000, 95.6164, 50000)] };
  const until30 = [{ date: "2026-12-28", nav: 96 }, { date: "2026-12-29", nav: 95.6164 }, { date: "2026-12-30", nav: 94.8257 }];

  test("is overruled by a newer published price, even one from before the upload", () => {
    const holdings = valueHoldings(upload, new Map([["1", until30]]));
    expect(holdings[0]).toMatchObject({ currentValue: 94825.7, priceDate: "2026-12-30", fromFile: false });
    expect(growth([upload], new Map([["1", until30]]))).toEqual([{ date: "2026-12-31", invested: 50000, worth: 94825.7 }]);
  });

  test("is overruled even when the file's own price is missing from the history", () => {
    // The real case: mfapi.in runs days behind, and AMFI adds only its newest price.
    const gap = new Map([["1", [{ date: "2026-12-24", nav: 95.6431 }, { date: "2026-12-30", nav: 94.8257 }]]]);
    expect(valueHoldings(upload, gap)[0]).toMatchObject({ currentValue: 94825.7, priceDate: "2026-12-30", fromFile: false });
  });

  test("on a Monday, Friday's published price is as new as the file can be", () => {
    const friday = new Map([["1", [{ date: "2027-01-01", nav: 90 }]]]);
    expect(valueHoldings({ ...upload, asOf: "2027-01-04" }, friday)[0]).toMatchObject({ currentValue: 90000, fromFile: false });
  });

  test("gets the price's real date when nothing newer is known", () => {
    const holdings = valueHoldings(upload, new Map([["1", until30.slice(0, 2)]]));
    expect(holdings[0]).toMatchObject({ currentValue: 95616.4, priceDate: "2026-12-29", fromFile: false });
  });

  test("an equal price from long ago proves nothing", () => {
    const old = new Map([["1", [{ date: "2026-10-01", nav: 95.6164 }, { date: "2026-10-02", nav: 80 }]]]);
    expect(valueHoldings(upload, old)[0]).toMatchObject({ currentValue: 95616.4, fromFile: true });
  });
});
