import { connection } from "next/server";
import { Suspense } from "react";
import { addUp, history } from "@/analytics/netWorth";
import { summarise } from "@/analytics/portfolio";
import { getDb } from "@/db/client";
import { allChecks, allSources, type Check, type Source } from "@/db/netWorth";
import { today } from "@/services/importHoldings";
import { formatDate, formatGain, formatPercent, formatRupees, priceSource } from "./format";
import { LineChart } from "./LineChart";
import { loadPortfolio } from "./loadPortfolio";
import { Strip } from "./Strip";
import { AddSource } from "./net-worth/AddSource";
import { StopSource } from "./net-worth/StopSource";
import { UpdatePanel, type Suggestion } from "./net-worth/UpdatePanel";

export default function NetWorthPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Net worth</h1>
      <Suspense fallback={<p className="text-muted">Loading your net worth</p>}>
        <NetWorth />
      </Suspense>
    </>
  );
}

async function NetWorth() {
  await connection(); // read the database on each visit, never at build time
  const { portfolio, problem } = await loadPortfolio();
  if (problem) {
    return (
      <p role="alert" className="panel">
        {problem}
      </p>
    );
  }

  const db = await getDb();
  const [sources, checks] = await Promise.all([allSources(db), allChecks(db)]);
  const tracked = sources.filter((source) => !source.stopped);
  const latest = checks.at(-1);

  const suggestions: Record<string, Suggestion> = {};
  const linked = tracked.find((source) => source.isPortfolio);
  if (linked && portfolio) {
    const { current, invested } = summarise(portfolio.holdings);
    const from = `your Zerodha MF portfolio, prices of ${priceSource(portfolio.holdings)}`;
    suggestions[linked.id] = { worth: current, invested, from };
  }

  return (
    <>
      {latest && <Summary checks={checks} />}
      <UpdatePanel
        today={today()}
        sources={tracked}
        last={latest?.entries ?? []}
        lastDate={latest?.date}
        savedDates={checks.map((check) => check.date)}
        suggestions={suggestions}
      />
      {checks.length > 1 && (
        <section className="panel flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold">Over time</h2>
          <LineChart
            dates={checks.map((check) => check.date)}
            series={[{ name: "Net worth", values: checks.map((check) => check.total) }]}
          />
        </section>
      )}
      <SourceTable sources={sources} latest={latest} />
      {latest && <HistoryTable checks={checks} />}
    </>
  );
}

function Summary({ checks }: { checks: Check[] }) {
  const rows = history(checks);
  const [first, latest] = [rows[0], rows[rows.length - 1]];
  const before = rows.at(-2);
  return (
    <Strip
      items={[
        { label: "Net worth", value: formatRupees(latest.total), note: `On ${formatDate(latest.date)}` },
        {
          label: "Since the check before",
          value: latest.change === null ? "n/a" : formatGain(latest.change),
          note: before && `${formatPercent(latest.changePercent)} since ${formatDate(before.date)}`,
        },
        {
          label: "Since you started",
          value: before ? formatGain(latest.total - first.total) : "n/a",
          note: before && `From ${formatRupees(first.total)} on ${formatDate(first.date)}`,
        },
      ]}
    />
  );
}

function SourceTable({ sources, latest }: { sources: Source[]; latest?: Check }) {
  const entries = latest?.entries ?? [];
  const entryOf = (id: string) => entries.find((entry) => entry.sourceId === id);
  const rows = sources
    .filter((source) => !source.stopped || entryOf(source.id))
    .sort((a, b) => (entryOf(b.id)?.worth ?? -1) - (entryOf(a.id)?.worth ?? -1));

  return (
    <section className="panel flex flex-col gap-3">
      <h2 className="text-[15px] font-semibold">Where your money is</h2>
      {rows.length === 0 ? (
        <p className="text-muted">Add each place you keep money, such as a pension or a bank deposit.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="data-table min-w-[720px]">
            <thead>
              <tr>
                <th scope="col">Source</th>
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
                  Gain
                </th>
                <th scope="col">
                  <span className="sr-only">Stop tracking</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ id, name, stopped }) => {
                const entry = entryOf(id);
                const gain = entry ? addUp([entry]).gain : null;
                return (
                  <tr key={id}>
                    <th scope="row">{name}</th>
                    <td className="num">{entry?.invested == null ? "n/a" : formatRupees(entry.invested)}</td>
                    <td className="num">{entry ? formatRupees(entry.worth) : "Not entered yet"}</td>
                    <td className="num">
                      {entry && latest?.total ? `${((entry.worth / latest.total) * 100).toFixed(1)}%` : "n/a"}
                    </td>
                    <td className="num">{gain === null ? "n/a" : formatGain(gain)}</td>
                    <td className="num">
                      {stopped ? <span className="text-muted">Stopped</span> : <StopSource id={id} name={name} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <AddSource />
    </section>
  );
}

function HistoryTable({ checks }: { checks: Check[] }) {
  return (
    <section className="panel flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold">All checks</h2>
      <div className="relative overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col" className="num">
                Net worth
              </th>
              <th scope="col" className="num">
                Change
              </th>
              <th scope="col" className="num">
                Change %
              </th>
            </tr>
          </thead>
          <tbody>
            {history(checks)
              .reverse()
              .map(({ date, total, change, changePercent }) => (
                <tr key={date}>
                  <th scope="row">{formatDate(date)}</th>
                  <td className="num">{formatRupees(total)}</td>
                  <td className="num">{change === null ? "n/a" : formatGain(change)}</td>
                  <td className="num">{formatPercent(changePercent)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="text-[13px] text-muted">
        Change includes money you added, and the gaps between checks differ. So it is not a yearly return.
      </p>
    </section>
  );
}
