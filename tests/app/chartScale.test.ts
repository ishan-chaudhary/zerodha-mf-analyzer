import { dateTicks, valueTicks } from "@/app/chartScale";

test("value ticks are round numbers that cover the highest value", () => {
  expect(valueTicks(1000000)).toEqual([0, 250000, 500000, 750000, 1000000]);
  expect(valueTicks(20897)).toEqual([0, 10000, 20000, 30000]);
  expect(valueTicks(95.6)).toEqual([0, 25, 50, 75, 100]);
  expect(valueTicks(0)).toEqual([0, 1]);
});

test("date ticks show days for a short span and months for a long one", () => {
  expect(dateTicks("2026-12-10", "2026-12-14").map((t) => t.label)).toEqual(["10 Dec", "14 Dec"]);
  const long = dateTicks("2021-12-29", "2026-12-29");
  expect(long.map((t) => t.label)).toEqual(["Dec 2021", "Dec 2022", "Dec 2023", "Dec 2024", "Dec 2025", "Dec 2026"]);
  expect(long[0].position).toBe(0);
  expect(long.at(-1)?.position).toBe(1);
});

test("no label appears twice, whatever the span", () => {
  for (const to of ["2026-12-30", "2027-02-01", "2027-08-31", "2027-10-20", "2028-03-01"]) {
    const labels = dateTicks("2026-09-01", to).map((t) => t.label);
    expect(new Set(labels).size).toBe(labels.length);
  }
});
