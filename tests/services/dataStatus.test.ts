import type { FundData } from "@/db/fundData";
import { dataStatus } from "@/services/dataStatus";

const now = new Date("2026-12-31T10:00:00");
const full: FundData = {
  prices: [{ date: "2026-12-29", nav: 1 }], historyTo: "2026-12-24", isGrowth: true,
  details: { expenseRatio: 1, expenseRatioDate: "2026-11-30", sizeCrore: 1 },
};
const older: FundData = { prices: [{ date: "2026-12-28", nav: 1 }] };
const run = (problems: { source: string; fund: string | null; message: string }[] = [], day = "2026-12-30") => ({
  finishedAt: new Date(`${day}T10:00:00`), problems,
});
const status = (...args: Parameters<typeof dataStatus>) => dataStatus(...args).map((row) => row.status);

test("counts funds and shows the oldest date", () => {
  const rows = dataStatus(["1", "2"], new Map([["1", full], ["2", older]]), run(), now);
  expect(rows).toEqual([
    { data: "Fund list and prices", source: "AMFI", covered: 2, asOf: "2026-12-28", status: "Up to date", ok: true, missing: [] },
    { data: "Price history", source: "mfapi.in", covered: 1, asOf: "2026-12-24", status: "1 missing", ok: false, missing: ["2"] },
    { data: "Costs and size", source: "AMFI and mf.captnemo.in", covered: 1, asOf: "2026-11-30", status: "1 missing", ok: false, missing: ["2"] },
  ]);
});
test("a failed source says so", () => {
  const problems = [{ source: "Price history", fund: "A", message: "down" }];
  expect(status(["1"], new Map([["1", full]]), run(problems), now)).toEqual(["Up to date", "Last refresh failed for 1", "Up to date"]);
});
test("a source that failed for every fund says just that", () => {
  const problems = [{ source: "Price history", fund: null, message: "down" }];
  expect(status(["1"], new Map([["1", full]]), run(problems), now)[1]).toBe("Last refresh failed");
});
test("says when a refresh is due or has never run", () => {
  expect(status(["1"], new Map([["1", full]]), run([], "2026-12-20"), now)[0]).toBe("Refresh due");
  expect(status(["1"], new Map(), null, now)).toEqual(Array(3).fill("Not refreshed yet"));
});
test("does not call funds missing when the download failed or never ran", () => {
  const problems = [{ source: "Costs and size", fund: null, message: "down" }];
  expect(dataStatus(["2"], new Map([["2", older]]), run(problems), now)[2].missing).toEqual([]);
  expect(dataStatus(["2"], new Map(), null, now)[2].missing).toEqual([]);
});
