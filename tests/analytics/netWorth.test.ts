import { addUp, history } from "@/analytics/netWorth";

test("adds up the sources, and the gain only where the invested amount is known", () => {
  const entries = [
    { sourceId: "funds", worth: 1500, invested: 1000 },
    { sourceId: "pension", worth: 500.25, invested: null },
  ];
  expect(addUp(entries)).toEqual({ worth: 2000.25, invested: 1000, gain: 500 });
  expect(addUp([entries[1]])).toEqual({ worth: 500.25, invested: null, gain: null });
});

test("compares each check with the one before it", () => {
  const checks = [
    { date: "2026-01-10", total: 1000 },
    { date: "2026-02-10", total: 1100 },
    { date: "2026-03-10", total: 990 },
  ];
  expect(history(checks)).toEqual([
    { date: "2026-01-10", total: 1000, change: null, changePercent: null },
    { date: "2026-02-10", total: 1100, change: 100, changePercent: 10 },
    { date: "2026-03-10", total: 990, change: -110, changePercent: -10 },
  ]);
});

test("there is no percentage after a check of zero", () => {
  expect(
    history([
      { date: "2026-01-10", total: 0 },
      { date: "2026-02-10", total: 100 },
    ])[1],
  ).toMatchObject({ change: 100, changePercent: null });
});
