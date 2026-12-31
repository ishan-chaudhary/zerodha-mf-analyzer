import { largestStocks, overlap } from "@/analytics/overlap";

const stock = (isin: string, weight: number) => ({ isin, name: `Stock ${isin}`, weight });

test("adds up the smaller weight of each shared stock", () => {
  const a = [stock("A", 8), stock("B", 5), stock("C", 2)];
  const b = [stock("B", 3), stock("A", 9), stock("D", 10)];
  expect(overlap(a, b)).toEqual({
    percent: 11,
    shared: [
      { isin: "A", name: "Stock A", a: 8, b: 9, shared: 8 },
      { isin: "B", name: "Stock B", a: 5, b: 3, shared: 3 },
    ],
  });
  expect(overlap(b, a).percent).toBe(11);
});
test("a fund overlaps with itself by all its shares, and with an unrelated fund by nothing", () => {
  expect(overlap([stock("A", 60), stock("B", 35)], [stock("A", 60), stock("B", 35)]).percent).toBe(95);
  expect(overlap([stock("A", 60)], [stock("B", 60)])).toEqual({ percent: 0, shared: [] });
});
test("finds the largest stocks across funds, by how much of each fund you own", () => {
  const funds = [
    { name: "One", worth: 1000, stocks: [stock("A", 10), stock("B", 5)] },
    { name: "Two", worth: 3000, stocks: [stock("B", 5)] },
  ];
  // The portfolio is 5,000: another 1,000 is in a gold fund.
  expect(largestStocks(funds, 5000)).toEqual([
    { isin: "B", name: "Stock B", worth: 200, percent: 4, heldBy: ["One", "Two"] },
    { isin: "A", name: "Stock A", worth: 100, percent: 2, heldBy: ["One"] },
  ]);
  expect(largestStocks(funds, 0)[0].percent).toBe(0);
});
