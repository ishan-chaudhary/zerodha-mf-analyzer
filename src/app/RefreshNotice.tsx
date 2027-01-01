import Link from "next/link";
import type { RefreshRun } from "@/db/fundData";
import { isRefreshDue, localDate } from "@/services/dataStatus";
import { formatDate } from "./format";

/** Says so when fund data is missing or over a week old. Otherwise shows nothing. */
export function RefreshNotice({ lastRefresh }: { lastRefresh: RefreshRun | null }) {
  if (!isRefreshDue(lastRefresh)) return null;
  return (
    <p className="rounded-md bg-review px-4.5 py-3 text-on-review">
      {lastRefresh
        ? `Prices and returns were last refreshed on ${formatDate(localDate(lastRefresh.finishedAt))}. `
        : "Returns and growth need public price data. "}
      <Link href="/data" className="underline">
        Refresh on the Data page
      </Link>
    </p>
  );
}
