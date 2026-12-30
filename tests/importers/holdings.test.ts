import { toHoldings } from "@/importers/holdings";
import { readSheet, type Sheet } from "@/importers/readSheet";
import { fixtureBytes, goodMapping } from "../helpers";

let sheet: Sheet;
beforeAll(async () => {
  sheet = await readSheet("holdings.csv", fixtureBytes);
});

const withCell = (row: number, header: string, value: string): Sheet => ({
  headers: sheet.headers,
  rows: sheet.rows.map((cells, i) =>
    cells.map((cell, j) => (i === row && sheet.headers[j] === header ? value : cell)),
  ),
});

test("reads holdings", () => {
  expect(toHoldings(sheet, goodMapping)[0]).toEqual({
    fundName: "Parag Parikh Flexi Cap Fund",
    isin: null,
    quantity: 100,
    averageCost: 50,
    lastPrice: 95.6164,
    investedValue: 5000,
    currentValue: 9561.64,
  });
});

test("rejects swapped columns", () => {
  expect(() => toHoldings(sheet, { ...goodMapping, lastPrice: "Avg. cost" })).toThrow("do not add up");
  expect(() => toHoldings(sheet, { ...goodMapping, investedValue: "P&L" })).toThrow("do not add up");
});

test("names the fund with a missing number", () => {
  expect(() => toHoldings(withCell(1, "Qty.", ""), goodMapping)).toThrow("Tata ELSS  Tax Saver Fund");
});

test("allows for Zerodha rounding the average cost", () => {
  // 1500.5 units at a true cost of 33.3840 is 50,092.69, but Zerodha shows the cost as 33.38.
  const rounded: Sheet = {
    headers: sheet.headers,
    rows: [["Fund A", "1500.5", "33.38", "40", "50092.69", "60020", "0", "0", "0"]],
  };
  expect(toHoldings(rounded, goodMapping)[0].investedValue).toBe(50092.69);
});

test("works out the invested amount when the file has no column for it", () => {
  expect(toHoldings(sheet, { ...goodMapping, investedValue: null })[2].investedValue).toBe(200);
});

test("rejects a file with a header and no funds", () => {
  expect(() => toHoldings({ headers: sheet.headers, rows: [] }, goodMapping)).toThrow("no funds");
});

test("rejects a negative cost, which means a wrong column", () => {
  const mapping = { ...goodMapping, averageCost: "Day chg.", investedValue: null };
  expect(() => toHoldings(sheet, mapping)).toThrow("do not add up");
});

test("ignores an ISIN column that does not hold ISINs", () => {
  expect(toHoldings(sheet, { ...goodMapping, isin: "P&L" })[0].isin).toBeNull();
});
