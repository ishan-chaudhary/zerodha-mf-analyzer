import { formatDate, formatNumber, formatPercent, formatRupees, priceSource, shortFundName } from "@/app/format";

test("shortens fund names", () => {
  expect(shortFundName("HDFC MID CAP FUND - DIRECT PLAN - GROWTH")).toBe("HDFC MID CAP");
  expect(shortFundName("Tata ELSS - Tax Saver Fund")).toBe("Tata ELSS");
  expect(shortFundName("Mirae Asset ELSS Tax Saver Fund - Direct Plan")).toBe("Mirae Asset ELSS");
  expect(shortFundName("UTI Nifty Midsmallcap 400 Momentum Quality 100 Index Fund")).toBe("UTI Nifty Midsmallcap 400 Momentum Quality 100 Index");
  expect(shortFundName("Fund")).toBe("Fund");
});

test("rupees use Indian grouping", () => {
  expect(formatRupees(1435154.58)).toBe("₹14,35,155");
  expect(formatRupees(-500)).toBe("-₹500");
});
test("percentages always show a sign", () => {
  expect(formatPercent(27.97)).toBe("+27.97%");
  expect(formatPercent(-0.5)).toBe("-0.50%");
  expect(formatPercent(0)).toBe("0.00%");
  expect(formatPercent(null)).toBe("n/a");
});
test("units and prices keep up to 4 decimals", () => {
  expect(formatNumber(2144.534)).toBe("2,144.534");
  expect(formatNumber(95.6164)).toBe("95.6164");
  expect(formatNumber(33.4)).toBe("33.40");
});
test("dates read naturally", () => {
  expect(formatDate("2026-12-29")).toBe("29 Dec 2026");
});
test("says where prices come from", () => {
  const known = { priceDate: "2026-12-30", fromFile: false };
  const file = { priceDate: "2026-12-31", fromFile: true };
  expect(priceSource([known, { ...known, priceDate: "2026-12-29" }])).toBe("29 Dec 2026");
  expect(priceSource([file])).toBe("your file of 31 Dec 2026");
  expect(priceSource([known, file])).toBe("30 Dec 2026 and your file of 31 Dec 2026");
});
