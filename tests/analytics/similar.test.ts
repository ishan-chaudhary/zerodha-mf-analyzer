import { benchmarkFor, groupOf, median } from "@/analytics/similar";

const group = (category: string, name = "Some Fund") => groupOf({ category, name })?.key;

test("joins AMFI's old and new spellings of a category", () => {
  expect(group("Equity Schemes - Small Cap Fund")).toBe(group("Equity Scheme - Small Cap Fund"));
  expect(group("Equity Schemes - ELSS- Tax Saver Fund")).toBe(group("Equity Scheme - ELSS"));
  expect(group("Income/Debt Oriented Schemes - Medium Term Fund")).toBe(group("Debt Scheme - Medium Duration Fund"));
  expect(group("Income/Debt Oriented Schemes - Banking and PSU Debt Fund")).toBe(group("Debt Scheme - Banking and PSU Fund"));
  expect(group("Equity Schemes - Small Cap Fund")).not.toBe(group("Equity Schemes - Mid Cap Fund"));
});

test("index funds are similar when they track the same index", () => {
  const a = groupOf({ category: "Index Funds - Equity Funds", name: "Zerodha CASE ELSS Tax Saver Nifty LargeMidcap 250 Index Fund" });
  const b = groupOf({ category: "Other Scheme - Index Funds", name: "HDFC NIFTY LargeMidcap 250 Index Fund" });
  expect(a).toMatchObject({ type: "index", label: "Nifty LargeMidcap 250 index funds" });
  expect(a?.key).toBe(b?.key);
  expect(group("Index Funds - Equity Funds", "UTI Nifty 50 Index Fund")).not.toBe(group("Index Funds - Equity Funds", "UTI Nifty 500 Index Fund"));
  expect(group("Index Funds - Equity Funds", "UTI Nifty 50 Equal Weight Index Fund")).not.toBe(group("Index Funds - Equity Funds", "UTI Nifty 50 Index Fund"));
});

test("gold funds are compared only with gold funds", () => {
  const gold = groupOf({ category: "Other Scheme - FoF Domestic", name: "SBI GOLD FUND" });
  expect(gold).toMatchObject({ type: "gold", label: "gold funds" });
  expect(group("Fund of Funds Scheme (Domestic) - Fund of Funds Scheme (Domestic)", "HDFC Gold ETF Fund of Fund")).toBe(gold?.key);
  for (const name of ["Edelweiss Gold and Silver ETF FOF", "DSP World Gold Mining Overseas Equity Omni FoF", "Alpha Income Plus FOF"])
    expect(group("Other Scheme - FoF Domestic", name)).not.toBe(gold?.key);
});

test("mixed groups and closed funds have no similar funds", () => {
  expect(groupOf({ category: "ELSS", name: "Alpha Closed ELSS" })).toBeNull(); // Close Ended Schemes(ELSS)
  expect(groupOf({ category: "Other Scheme - FoF Domestic", name: "Alpha Passive FOF" })).toBeNull();
  expect(groupOf({ category: "Equity Schemes - Thematic Fund", name: "Alpha Defence Fund" })).toBeNull();
});

test("knows the type of each fund", () => {
  expect(groupOf({ category: "Equity Schemes - Flexi Cap Fund", name: "A" })?.type).toBe("equity");
  expect(groupOf({ category: "Debt Scheme - Liquid Fund", name: "A" })?.type).toBe("debt");
  expect(groupOf({ category: "Index Funds - Debt Funds", name: "A CRISIL SDL June 2027 Index Fund" })?.type).toBe("index");
});

test("share funds get an index fund of their size, others none", () => {
  const benchmark = (category: string, name = "A") => benchmarkFor(groupOf({ category, name })!);
  expect(benchmark("Equity Scheme - Small Cap Fund")).toBe("147623");
  expect(benchmark("Equity Schemes - Mid Cap Fund")).toBe("147622");
  expect(benchmark("Equity Scheme - Large Cap Fund")).toBe("120716");
  expect(benchmark("Equity Scheme - ELSS")).toBe("147625");
  expect(benchmark("Debt Scheme - Liquid Fund")).toBeNull();
  expect(benchmark("Index Funds - Equity Funds", "A Nifty 50 Index Fund")).toBeNull();
});

test("the median is the middle value, or halfway between the middle two", () => {
  expect(median([9, 1, 4])).toBe(4);
  expect(median([1, 2, 4, 100])).toBe(3);
  expect(median([])).toBeNull();
});
