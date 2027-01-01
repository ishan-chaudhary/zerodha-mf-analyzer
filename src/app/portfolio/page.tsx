import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { fundStats } from "@/analytics/fundStats";
import { summarise } from "@/analytics/portfolio";
import type { FundData } from "@/db/fundData";
import type { Review } from "@/db/reviews";
import type { SnapshotHolding } from "@/db/snapshots";
import { VerdictPill } from "../expert/VerdictPill";
import { formatDate, formatGain, formatPercent, formatRupees, priceSource, shortCategory } from "../format";
import { LineChart } from "../LineChart";
import { loadPortfolio } from "../loadPortfolio";
import { RefreshNotice } from "../RefreshNotice";
import { Strip } from "../Strip";

export default function PortfolioPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Zerodha MF portfolio</h1>
      <Suspense fallback={<p className="text-muted">Loading your funds</p>}>
        <Portfolio />
      </Suspense>
    </>
  );
}

async function Portfolio() {
  await connection(); // read the database on each visit, never at build time
  const { portfolio, problem } = await loadPortfolio();

  if (problem || !portfolio) {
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

  const { holdings, points, funds, lastRefresh, review } = portfolio;
  const total = summarise(holdings);
  return (
    <>
      <p className="-mt-3 text-muted">Prices from {priceSource(holdings)}</p>
      <Strip
        items={[
          { label: "Worth now", value: formatRupees(total.current) },
          { label: "Invested", value: formatRupees(total.invested) },
          { label: "Gain", value: formatGain(total.gain) },
          { label: "Gain %", value: formatPercent(total.gainPercent) },
        ]}
      />
      <RefreshNotice lastRefresh={lastRefresh} />
      <section className="panel flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">Growth</h2>
        {points.length > 1 ? (
          <LineChart
            dates={points.map((point) => point.date)}
            series={[
              { name: "Worth", values: points.map((point) => point.worth) },
              { name: "Invested", values: points.map((point) => point.invested) },
            ]}
          />
        ) : (
          <p className="text-muted">
            Your growth starts from {formatDate(points[0].date)}, your first upload. The chart appears once there is a
            newer price.
          </p>
        )}
      </section>
      <FundTable holdings={holdings} total={total.current} funds={funds} review={review} />
    </>
  );
}

type FundTableProps = {
  holdings: SnapshotHolding[];
  total: number;
  funds: Map<string, FundData>;
  review: Review | null;
};

function FundTable({ holdings, total, funds, review }: FundTableProps) {
  const sorted = [...holdings].sort((a, b) => b.currentValue - a.currentValue);
  const share = (h: SnapshotHolding) => (total > 0 ? (h.currentValue / total) * 100 : 0);
  const largest = Math.max(...sorted.map(share), 1);
  const upTo = sorted.flatMap((h) => fundStats(funds.get(h.schemeCode)).upTo ?? []).sort()[0];

  return (
    <section className="panel flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold">Funds</h2>
      <div className="overflow-x-auto">
        <table className="data-table min-w-[1010px]">
          <thead>
            <tr>
              <th scope="col">Fund</th>
              <th scope="col">Verdict</th>
              <th scope="col" className="num">
                Invested
              </th>
              <th scope="col" className="num">
                Worth
              </th>
              <th scope="col" className="num">
                Share
              </th>
              <th scope="col" className="num">
                Your gain
              </th>
              <th scope="col" className="num">
                Fund, 3 years
              </th>
              <th scope="col" className="num">
                Fund, 5 years
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((h, i) => {
              const stats = fundStats(funds.get(h.schemeCode));
              return (
                <tr key={`${h.schemeCode}-${i}`}>
                  <th scope="row">
                    <Link href={`/funds/${h.schemeCode}`} className="hover:text-link hover:underline">
                      {h.fundName}
                    </Link>
                    <div className="text-xs font-normal text-muted">{shortCategory(h.category)}</div>
                  </th>
                  <td>
                    <Link href="/expert" className="hover:underline">
                      <VerdictPill verdict={review?.verdicts.find((v) => v.schemeCode === h.schemeCode)?.verdict} />
                    </Link>
                  </td>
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
                  <td className="num">{formatPercent(stats.year3)}</td>
                  <td className="num">{formatPercent(stats.year5)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[13px] text-muted">
        3 and 5 years are the fund&apos;s own return per year, not yours{upTo && `, up to ${formatDate(upTo)}`}. Click a
        fund to see why a return is n/a.
      </p>
    </section>
  );
}
