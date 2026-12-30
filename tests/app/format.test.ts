import { formatDate, formatNumber, formatPercent, formatRupees } from "@/app/format";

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
