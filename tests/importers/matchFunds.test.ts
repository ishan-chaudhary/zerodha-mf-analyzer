import { readFileSync } from "node:fs";
import type { Holding } from "@/importers/holdings";
import { matchFund, searchSchemes } from "@/importers/matchFunds";
import { parseNavAll } from "@/sources/amfi";

const schemes = parseNavAll(readFileSync("tests/fixtures/navall.txt", "utf8"));

const holding = (fundName: string, lastPrice: number, isin: string | null = null): Holding => ({
  fundName, isin, lastPrice, quantity: 1, averageCost: 1, investedValue: 1, currentValue: lastPrice,
});
const matchedCode = (h: Holding) => {
  const match = matchFund(h, schemes);
  return match.status === "matched" ? match.scheme.schemeCode : match.status;
};

test("same price in two plans: picks Direct Growth", () => {
  expect(matchedCode(holding("Parag Parikh Flexi Cap Fund", 95.6164))).toBe("122639");
});
test("ignores spacing, case and punctuation", () => {
  expect(matchedCode(holding("Tata ELSS  Tax Saver Fund", 54.7833))).toBe("132756");
  expect(matchedCode(holding("SBI Gold Fund", 37.8677))).toBe("119788");
});
test("a price 3% away still matches by name", () => {
  expect(matchedCode(holding("Parag Parikh Flexi Cap Fund", 98.5))).toBe("122639");
});
test("a price 40% away asks the user", () => {
  expect(matchedCode(holding("Parag Parikh Flexi Cap Fund", 57))).toBe("choose");
});
test("two plans share a name: the exact price decides", () => {
  expect(matchedCode(holding("Axis Children's Fund", 31.9612))).toBe("135764");
});
test("two plans share a name and neither price fits: asks with both", () => {
  const match = matchFund(holding("Axis Children's Fund", 31.6), schemes);
  expect(match.status === "choose" && match.candidates.map((c) => c.schemeCode).sort()).toEqual(["135762", "135764"]);
});
test("unknown name: offers the closest names first", () => {
  const match = matchFund(holding("Parag Parikh Flexicap", 95), schemes);
  expect(match.status === "choose" && match.candidates[0].schemeCode).toBe("122639");
  expect(match.status === "choose" && match.candidates.length).toBeLessThanOrEqual(5);
});
test("an ISIN in the file wins over the name", () => {
  expect(matchedCode(holding("Some other name", 1, "INF277K01I86"))).toBe("132756");
});
test("an unknown ISIN asks the user", () => {
  expect(matchedCode(holding("SBI Gold Fund", 37.8677, "INF000000000"))).toBe("choose");
});

test("search finds any plan by the start of its words, Direct first", () => {
  const codes = (query: string) => searchSchemes(query, schemes).map((s) => s.schemeCode);
  expect(codes("parag flex")).toEqual(["122639", "153964", "122640"]);
  expect(codes("PPFAS idcw")).toEqual(["153964"]);
  expect(codes("nothing here")).toEqual([]);
  expect(codes("  ")).toEqual([]);
});
