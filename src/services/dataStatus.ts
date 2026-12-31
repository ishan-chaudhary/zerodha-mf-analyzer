import type { FundData, RefreshRun } from "@/db/fundData";

const WEEK_MS = 8 * 24 * 60 * 60 * 1000; // a week, and a day to spare

const SOURCES: { data: string; source: string; dateOf: (fund: FundData) => string | null | undefined }[] = [
  { data: "Fund list and prices", source: "AMFI", dateOf: (fund) => fund.prices.at(-1)?.date },
  { data: "Price history", source: "mfapi.in", dateOf: (fund) => fund.historyTo },
  { data: "Costs and size", source: "AMFI and mf.captnemo.in", dateOf: (fund) => fund.details?.expenseRatioDate },
];

/** One line per source: how many funds it covers, how old it is and whether the last refresh worked. */
export function dataStatus(codes: string[], funds: Map<string, FundData>, run: RefreshRun | null, now = new Date()) {
  const due = isRefreshDue(run, now);
  return SOURCES.map(({ data, source, dateOf }) => {
    const dates = codes.flatMap((code) => {
      const fund = funds.get(code);
      return (fund && dateOf(fund)) || [];
    });
    const failed = run?.problems.filter((problem) => problem.source === data) ?? [];
    const missing = codes.filter((code) => {
      const fund = funds.get(code);
      return !fund || !dateOf(fund);
    });

    let status = "Up to date";
    if (!run) status = "Not refreshed yet";
    else if (failed.some((problem) => problem.fund === null)) status = "Last refresh failed";
    else if (failed.length > 0) status = `Last refresh failed for ${failed.length}`;
    else if (due) status = "Refresh due";
    else if (missing.length > 0) status = `${missing.length} missing`;

    // The oldest date, so nothing looks fresher than it is.
    return {
      data,
      source,
      covered: dates.length,
      asOf: dates.sort()[0] ?? null,
      status,
      ok: status === "Up to date",
      /** Codes of the funds the source doesn't have. Empty while a failed or overdue refresh could be the reason. */
      missing: status.endsWith("missing") ? missing : [],
    };
  });
}

export const isRefreshDue = (run: RefreshRun | null, now = new Date()) =>
  !run || now.getTime() - run.finishedAt.getTime() > WEEK_MS;

/** A moment as this computer's date, YYYY-MM-DD. */
export const localDate = (date: Date) => date.toLocaleDateString("en-CA");
