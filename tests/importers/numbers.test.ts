import { parseNumber } from "@/importers/numbers";

test.each([
  ["1,43,000.50", 143000.5],
  ["₹ 95.61", 95.61],
  ["-0.44", -0.44],
  ["(12.5)", -12.5],
  ["", null],
  ["-", null],
  ["abc", null],
  ["12abc", null],
  ["1.2.3", null],
])("parses %j as %j", (text, expected) => {
  expect(parseNumber(text)).toBe(expected);
});
