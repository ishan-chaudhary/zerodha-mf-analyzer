import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { HIGH_OVERLAP, largestStocks, overlap } from "@/analytics/overlap";
import { summarise } from "@/analytics/portfolio";
import { fundsNeedingFile, holdsShares } from "@/services/stockLists";
import { countFunds, formatDate, formatRupees, shortFundName } from "../format";
import { loadPortfolio } from "../loadPortfolio";
import { Strip } from "../Strip";
import { PairGrid, type Pair } from "./PairGrid";

const LARGEST = 10;

export default function OverlapPage() {
  return (
    <>
      <header>
        <h1 className="text-xl font-semibold">Overlap</h1>
        <p className="text-muted">
          How much of two funds is invested in the same stocks. {HIGH_OVERLAP}% or more is high.
        </p>
      </header>
      <Suspense fallback={<p className="text-muted">Comparing your funds</p>}>
        <Overlap />
      </Suspense>
    </>
  );
}

async function Overlap() {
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

  const { holdings, funds, lastRefresh } = portfolio;
  // One fund can be on two rows of your file.
  const held = [...Map.groupBy(holdings, (h) => h.schemeCode)].map(([code, rows]) => {
    const list = funds.get(code)?.stockList;
    return {
      code,
      name: shortFundName(rows[0].fundName),
      worth: summarise(rows).current,
      shares: holdsShares(rows[0]),
      list,
      stocks: list?.stocks ?? [],
    };
  });
  const compared = held.filter((fund) => fund.stocks.length > 0).sort((a, b) => b.worth - a.worth);
  const waiting = held.filter((fund) => fund.shares && !fund.list);
  const noShares = held.filter((fund) => !compared.includes(fund) && !waiting.includes(fund));

  const pairs: Pair[] = compared.flatMap((a, i) =>
    compared.slice(i + 1).map((b, j) => {
      const { percent, shared } = overlap(a.stocks, b.stocks);
      return { a: i, b: i + 1 + j, percent, count: shared.length, top: shared.slice(0, LARGEST) };
    }),
  );
  const highest = pairs.reduce<Pair | null>((best, pair) => (best && best.percent >= pair.percent ? best : pair), null);
  const stocks = largestStocks(compared, summarise(holdings).current).slice(0, LARGEST);
  const dates = compared.flatMap((fund) => fund.list?.asOf ?? []).sort();
  const needed = fundsNeedingFile(holdings, funds, lastRefresh).length;

  return (
    <>
      {waiting.length > 0 && (
        <p className="rounded-md border border-needs-edge bg-needs px-4.5 py-3 text-on-needs">
          Not compared yet, because their stock lists are missing: {waiting.map((fund) => fund.name).join(", ")}.{" "}
          <Link href="/data" className="underline">
            {needed > 0 ? "Upload their files on the Data page" : "Refresh on the Data page"}
          </Link>
        </p>
      )}
      {highest ? (
        <>
          <Strip
            items={[
              {
                label: "Highest overlap",
                value: `${highest.percent.toFixed(0)}%`,
                note: `${compared[highest.a].name} and ${compared[highest.b].name}`,
              },
              {
                label: `Pairs at ${HIGH_OVERLAP}% or more`,
                value: `${pairs.filter((pair) => Math.round(pair.percent) >= HIGH_OVERLAP).length} of ${pairs.length}`,
                note: `${compared.length} funds compared`,
              },
              {
                label: "Largest single stock",
                value: `${stocks[0].percent.toFixed(2)}%`,
                note: `${stocks[0].name}, across ${countFunds(stocks[0].heldBy.length)}`,
              },
              {
                label: "Not compared",
                value: countFunds(noShares.length),
                note: noShares.length > 0 ? "They hold no shares" : "All your funds hold shares",
              },
            ]}
          />
          <PairGrid names={compared.map((fund) => fund.name)} pairs={pairs} start={pairs.indexOf(highest)} />
        </>
      ) : (
        <p className="panel text-muted">At least two funds need a stock list before they can be compared.</p>
      )}
      {stocks.length > 0 && <LargestStocks stocks={stocks} dates={dates} incomplete={waiting.length > 0} />}
    </>
  );
}

type LargestStocksProps = { stocks: ReturnType<typeof largestStocks>; dates: string[]; incomplete: boolean };

function LargestStocks({ stocks, dates, incomplete }: LargestStocksProps) {
  const [oldest, newest] = [dates[0], dates[dates.length - 1]];
  return (
    <section className="panel flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold">Your largest stocks across all funds</h2>
      <div className="overflow-x-auto">
        <table className="data-table min-w-[680px]">
          <thead>
            <tr>
              <th scope="col">Stock</th>
              <th scope="col" className="num">
                Share of portfolio
              </th>
              <th scope="col" className="num">
                Worth
              </th>
              <th scope="col">Held by</th>
            </tr>
          </thead>
          <tbody>
            {stocks.map((stock) => (
              <tr key={stock.isin}>
                <th scope="row">{stock.name}</th>
                <td className="num">{stock.percent.toFixed(2)}%</td>
                <td className="num">{formatRupees(stock.worth)}</td>
                <td className="text-[13px]">{stock.heldBy.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[13px] text-muted">
        Stock lists from {formatDate(oldest)}
        {newest !== oldest && ` to ${formatDate(newest)}`}. Funds publish them once a month, so today&apos;s holdings
        can differ.
        {incomplete && " Funds without a list are not counted, so the true percentages can be higher."}
      </p>
    </section>
  );
}
