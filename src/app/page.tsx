import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { summarise } from "@/analytics/portfolio";
import type { SnapshotHolding } from "@/db/snapshots";
import { formatDate, formatNumber, formatPercent, formatRupees } from "./format";
import { loadPortfolio } from "./loadPortfolio";
import { Strip } from "./Strip";

export default function PortfolioPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Portfolio</h1>
      <Suspense fallback={<p className="text-muted">Loading your funds</p>}>
        <Portfolio />
      </Suspense>
    </>
  );
}

async function Portfolio() {
  await connection(); // read the database on each visit, never at build time
  const { snapshot, problem } = await loadPortfolio();

  if (problem || !snapshot) {
    return (
      <section className="panel flex flex-col items-start gap-3">
        {problem ? (
          <p role="alert">{problem}</p>
        ) : (
          <>
            <h2 className="text-base font-semibold">No holdings yet</h2>
            <p className="text-muted">Upload your Zerodha holdings file to see your funds here.</p>
            <Link href="/data" className="button-main">
              Upload holdings
            </Link>
          </>
        )}
      </section>
    );
  }

  const total = summarise(snapshot.holdings);
  return (
    <>
      <p className="-mt-3 text-muted">As of {formatDate(snapshot.asOf)}</p>
      <Strip
        items={[
          { label: "Worth now", value: formatRupees(total.current) },
          { label: "Invested", value: formatRupees(total.invested) },
          { label: "Gain", value: formatRupees(total.gain) },
          { label: "Gain %", value: formatPercent(total.gainPercent) },
        ]}
      />
      <FundTable holdings={snapshot.holdings} total={total.current} />
    </>
  );
}

function FundTable({ holdings, total }: { holdings: SnapshotHolding[]; total: number }) {
  const sorted = [...holdings].sort((a, b) => b.currentValue - a.currentValue);
  const share = (h: SnapshotHolding) => (total > 0 ? (h.currentValue / total) * 100 : 0);
  const largest = Math.max(...sorted.map(share), 1);

  return (
    <section className="panel flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold">Funds</h2>
      <div className="overflow-x-auto">
        <table className="data-table min-w-[960px]">
          <thead>
            <tr>
              <th scope="col">Fund</th>
              <th scope="col" className="num">Units</th>
              <th scope="col" className="num">Average cost</th>
              <th scope="col" className="num">Price</th>
              <th scope="col" className="num">Invested</th>
              <th scope="col" className="num">Worth</th>
              <th scope="col" className="num">Share</th>
              <th scope="col" className="num">Gain</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((h, i) => (
              <tr key={`${h.schemeCode}-${i}`}>
                <th scope="row">
                  {h.fundName}
                  <div className="text-xs font-normal text-muted">{shortCategory(h.category)}</div>
                </th>
                <td className="num">{formatNumber(h.quantity)}</td>
                <td className="num">{formatNumber(h.averageCost)}</td>
                <td className="num">{formatNumber(h.lastPrice)}</td>
                <td className="num">{formatRupees(h.investedValue)}</td>
                <td className="num">{formatRupees(h.currentValue)}</td>
                <td className="num">
                  <div className="flex items-center justify-end gap-2">
                    {share(h).toFixed(1)}%
                    <span aria-hidden className="h-1.5 w-15 rounded-full bg-track">
                      <span
                        className="block h-full rounded-full bg-chart"
                        style={{ width: `${(share(h) / largest) * 100}%` }}
                      />
                    </span>
                  </div>
                </td>
                <td className="num">{formatPercent(summarise([h]).gainPercent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** "Equity Scheme - Flexi Cap Fund" -> "Flexi Cap Fund" */
const shortCategory = (category: string) => category.replace(/^[^-]*scheme[^-]*-\s*/i, "");
