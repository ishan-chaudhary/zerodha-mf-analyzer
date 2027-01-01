import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { Verdict } from "@/agent/choices";
import type { SavedVerdict } from "@/db/reviews";
import { localDate } from "@/services/dataStatus";
import { formatDate, shortFundName } from "../format";
import { loadPortfolio } from "../loadPortfolio";
import { RefreshNotice } from "../RefreshNotice";
import { Strip } from "../Strip";
import { AllVerdicts } from "./AllVerdicts";
import { AskBox } from "./AskBox";
import { ReviewPanel } from "./ReviewPanel";
import { VerdictCard } from "./VerdictCard";

export default function ExpertPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Expert</h1>
      <Suspense fallback={<p className="text-muted">Loading the last review</p>}>
        <Expert />
      </Suspense>
      <p className="text-muted">These are automated observations, not professional financial advice.</p>
    </>
  );
}

const ORDER: Verdict[] = ["review", "watch", "keep", "not enough data"];

async function Expert() {
  await connection();
  const { portfolio, problem } = await loadPortfolio();
  if (problem)
    return (
      <p role="alert" className="panel">
        {problem}
      </p>
    );
  if (!portfolio) {
    return (
      <p className="panel">
        No holdings yet.{" "}
        <Link href="/data" className="text-link underline">
          Upload your holdings
        </Link>{" "}
        first.
      </p>
    );
  }

  const { holdings, review, lastRefresh } = portfolio;
  const names = new Map(holdings.map((h) => [h.schemeCode, h.fundName]));
  // The review may be from before your last upload: leave out funds you sold, and list new ones.
  const verdicts = (review?.verdicts ?? [])
    .filter((v) => names.has(v.schemeCode))
    .sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict));
  const unreviewed = [...names].filter(([code]) => !verdicts.some((v) => v.schemeCode === code));
  const pricesUpTo = verdicts.flatMap((v) => v.facts.measures.year1.asOf ?? []).sort()[0];
  const attention = verdicts.filter((v) => v.verdict === "review" || v.verdict === "watch");

  return (
    <>
      <RefreshNotice lastRefresh={lastRefresh} />
      <ReviewPanel
        fundCount={names.size}
        last={
          review
            ? `Reviewed ${formatDate(localDate(review.reviewedAt))}${pricesUpTo ? `, using prices from ${formatDate(pricesUpTo)}` : ""}.`
            : "Compares each fund with similar funds, an index fund and your other funds."
        }
      >
        {review && (
          <>
            <Strip items={ORDER.map((verdict) => count(verdict, verdicts))} />
            {unreviewed.length > 0 && (
              <p className="panel text-muted">
                Added since this review: {unreviewed.map(([, name]) => shortFundName(name)).join(", ")}. Review again to
                include them.
              </p>
            )}
            <div className="grid gap-3.5 xl:grid-cols-2">
              {attention.map((verdict) => (
                <VerdictCard key={verdict.schemeCode} {...verdict} />
              ))}
            </div>
            <AllVerdicts verdicts={verdicts} />
          </>
        )}
      </ReviewPanel>
      <AskBox />
    </>
  );
}

function count(verdict: Verdict, verdicts: SavedVerdict[]) {
  const funds = verdicts.filter((v) => v.verdict === verdict);
  const label = verdict[0].toUpperCase() + verdict.slice(1);
  const names =
    funds
      .slice(0, 2)
      .map((v) => shortFundName(v.name))
      .join(", ") + (funds.length > 2 ? ` and ${funds.length - 2} more` : "");
  return { label, value: String(funds.length), note: verdict === "keep" ? "No action" : names || "None" };
}
