import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { Verdict } from "@/agent/checks";
import type { SavedVerdict } from "@/db/reviews";
import { localDate } from "@/services/dataStatus";
import { formatDate, formatPercent, shortFundName } from "../format";
import { loadPortfolio } from "../loadPortfolio";
import { RefreshNotice } from "../RefreshNotice";
import { Strip } from "../Strip";
import { AskBox } from "./AskBox";
import { Figures } from "./Figures";
import { ReviewButton } from "./ReviewButton";
import { VerdictPill } from "./VerdictPill";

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

const ORDER: Verdict["verdict"][] = ["review", "watch", "keep", "not enough data"];

async function Expert() {
  await connection();
  const { portfolio, problem } = await loadPortfolio();
  if (problem) return <p role="alert" className="panel">{problem}</p>;
  if (!portfolio) {
    return (
      <p className="panel">
        No holdings yet. <Link href="/data" className="text-link underline">Upload your holdings</Link> first.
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
      <ReviewButton
        last={
          review
            ? `Reviewed ${formatDate(localDate(review.reviewedAt))}${pricesUpTo ? `, using prices from ${formatDate(pricesUpTo)}` : ""}.`
            : "Compares each fund with similar funds, an index fund and your other funds."
        }
      />
      <RefreshNotice lastRefresh={lastRefresh} />
      {review && (
        <>
          <Strip items={ORDER.map((verdict) => count(verdict, verdicts))} />
          {unreviewed.length > 0 && (
            <p className="panel text-muted">Added since this review: {unreviewed.map(([, name]) => shortFundName(name)).join(", ")}. Review again to include them.</p>
          )}
          <div className="grid gap-3.5 xl:grid-cols-2">
            {attention.map((verdict) => <VerdictCard key={verdict.schemeCode} {...verdict} />)}
          </div>
          <AllVerdicts verdicts={verdicts} />
        </>
      )}
      <AskBox />
    </>
  );
}

function count(verdict: Verdict["verdict"], verdicts: SavedVerdict[]) {
  const funds = verdicts.filter((v) => v.verdict === verdict);
  const label = verdict[0].toUpperCase() + verdict.slice(1);
  const names = funds.slice(0, 2).map((v) => shortFundName(v.name)).join(", ") + (funds.length > 2 ? ` and ${funds.length - 2} more` : "");
  return { label, value: String(funds.length), note: verdict === "keep" ? "No action" : names || "None" };
}

function VerdictCard({ name, verdict, summary, reasons, wouldChange, facts }: SavedVerdict) {
  return (
    <section className="panel flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">{shortFundName(name)}</h2>
        <VerdictPill verdict={verdict} />
      </div>
      <p>{summary}</p>
      <Figures quotes={reasons} />
      <p className="text-[13px] text-muted">What would change this: {wouldChange}</p>
      {facts.notes.map((note) => <p key={note} className="text-[13px] text-muted">{note}</p>)}
    </section>
  );
}

function AllVerdicts({ verdicts }: { verdicts: SavedVerdict[] }) {
  const returns = (value: number | null) => (value === null ? "Too new" : formatPercent(value));
  return (
    <section className="panel flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold">All verdicts</h2>
      <div className="overflow-x-auto">
        <table className="data-table min-w-[860px]">
          <thead>
            <tr>
              <th scope="col">Fund</th>
              <th scope="col" className="num">3 years</th>
              <th scope="col" className="num">Similar</th>
              <th scope="col" className="num">5 years</th>
              <th scope="col" className="num">Similar</th>
              <th scope="col" className="num">Yearly cost</th>
              <th scope="col" className="num">Similar</th>
              <th scope="col">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {verdicts.map(({ schemeCode, name, verdict, summary, facts: { measures, similarFunds } }) => (
              <tr key={schemeCode}>
                <th scope="row">
                  <Link href={`/funds/${schemeCode}`} className="hover:text-link hover:underline">{shortFundName(name)}</Link>
                  <div className="text-xs font-normal text-muted">{similarFunds ? `Similar: ${similarFunds}` : "No similar funds to compare"}</div>
                  {verdict === "keep" && <div className="max-w-[46ch] text-xs font-normal text-muted">{summary}</div>}
                </th>
                <td className="num">{returns(measures.year3.value)}</td>
                <td className="num text-muted">{formatPercent(measures.year3.similar)}</td>
                <td className="num">{returns(measures.year5.value)}</td>
                <td className="num text-muted">{formatPercent(measures.year5.similar)}</td>
                <td className="num">{measures.cost.value === null ? "n/a" : `${measures.cost.value.toFixed(2)}%`}</td>
                <td className="num text-muted">{measures.cost.similar === null ? "n/a" : `${measures.cost.similar.toFixed(2)}%`}</td>
                <td><VerdictPill verdict={verdict} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[13px] text-muted">
        Returns are per year. Similar is the middle value of similar funds: half did better, half did worse. n/a means fewer than three of them have a figure.
      </p>
    </section>
  );
}
