import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { fundStats } from "@/analytics/fundStats";
import { summarise } from "@/analytics/portfolio";
import { yearsBefore } from "@/analytics/returns";
import { formatDate, formatNumber, formatPercent, formatPlainPercent, formatRupees, shortCategory } from "../../format";
import { LineChart } from "../../LineChart";
import { loadPortfolio } from "../../loadPortfolio";
import { RefreshNotice } from "../../RefreshNotice";
import { Strip } from "../../Strip";

export default function FundPage({ params }: PageProps<"/funds/[code]">) {
  return (
    <>
      <Link href="/portfolio" className="self-start text-link hover:underline">
        Back to portfolio
      </Link>
      <Suspense fallback={<p className="text-muted">Loading this fund</p>}>
        <Fund params={params} />
      </Suspense>
    </>
  );
}

async function Fund({ params }: { params: Promise<{ code: string }> }) {
  await connection();
  const [{ code }, { portfolio, problem }] = await Promise.all([params, loadPortfolio()]);
  if (problem)
    return (
      <p role="alert" className="panel">
        {problem}
      </p>
    );

  const held = portfolio?.holdings.filter((h) => h.schemeCode === code) ?? [];
  if (!portfolio || held.length === 0) return <p className="panel">This fund is not in your latest upload.</p>;

  const [{ fundName, category, fundHouse, lastPrice, priceDate, fromFile }] = held;
  const units = held.reduce((sum, h) => sum + h.quantity, 0);
  const total = summarise(held);
  const data = portfolio.funds.get(code);
  const stats = fundStats(data);
  const prices = data?.prices ?? [];
  const recent = prices.filter((price) => price.date >= yearsBefore(prices[prices.length - 1].date, 5));
  const details = data?.details;

  return (
    <>
      <header>
        <h1 className="text-xl font-semibold">{fundName}</h1>
        <p className="text-muted">
          {shortCategory(category)}, {fundHouse}
        </p>
      </header>
      <Strip
        items={[
          { label: "Worth now", value: formatRupees(total.current) },
          { label: "Invested", value: formatRupees(total.invested) },
          { label: "Your gain", value: formatPercent(total.gainPercent) },
          { label: "Units", value: formatNumber(units) },
          { label: "Average cost", value: units > 0 ? `₹${formatNumber(total.invested / units)}` : "n/a" },
          {
            label: fromFile ? "Price in your file" : `Price, ${formatDate(priceDate)}`,
            value: `₹${formatNumber(lastPrice)}`,
          },
        ]}
      />
      <RefreshNotice lastRefresh={portfolio.lastRefresh} />
      {data && !data.isGrowth && (
        <p className="panel text-muted">
          {data.paysOut
            ? "This plan pays out dividends, so its price drops at each payout. Returns worked out from the price would be wrong, so they are not shown."
            : "AMFI's list doesn't say whether this plan pays out dividends. If it does, returns worked out from the price would be wrong, so they are not shown."}
        </p>
      )}
      <div className="flex flex-wrap gap-3.5">
        <Facts
          title="Fund return per year"
          note={
            stats.upTo
              ? `Up to ${formatDate(stats.upTo)}. How the fund did, whenever you bought it. n/a means it is too new.`
              : "How the fund did, whenever you bought it."
          }
          rows={[
            ["1 year", formatPercent(stats.year1)],
            ["3 years", formatPercent(stats.year3)],
            ["5 years", formatPercent(stats.year5)],
          ]}
        />
        <Facts
          title="Risk"
          note={`${stats.from && stats.upTo ? `${formatDate(stats.from)} to ${formatDate(stats.upTo)}. ` : ""}Volatility is how much the price swings in a typical year. Largest fall is the worst drop from a high point.`}
          rows={[
            ["Volatility", formatPlainPercent(stats.volatility)],
            ["Largest fall", formatPercent(stats.largestFall)],
          ]}
        />
        <Facts
          title="Cost and size"
          note={details?.expenseRatioDate ? `Cost as of ${formatDate(details.expenseRatioDate)}.` : ""}
          rows={[
            ["Yearly cost", formatPlainPercent(details?.expenseRatio || null)],
            ["Fund size", details?.sizeCrore ? `${formatRupees(details.sizeCrore)} crore` : "n/a"],
          ]}
        />
      </div>
      <section className="panel flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">
          Price of one unit{recent.length > 1 && ` since ${formatDate(recent[0].date)}`}
        </h2>
        {recent.length > 1 ? (
          <LineChart
            exact
            dates={recent.map((p) => p.date)}
            series={[{ name: "Price", values: recent.map((p) => p.nav) }]}
          />
        ) : (
          <p className="text-muted">
            No price history yet.{" "}
            <Link href="/data" className="text-link underline">
              Refresh it on the Data page
            </Link>
            .
          </p>
        )}
      </section>
    </>
  );
}

function Facts({ title, rows, note }: { title: string; rows: [string, string][]; note: string }) {
  return (
    <section className="panel flex flex-[1_1_240px] flex-col gap-2.5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <dl className="flex flex-col gap-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] text-muted empty:hidden">{note}</p>
    </section>
  );
}
