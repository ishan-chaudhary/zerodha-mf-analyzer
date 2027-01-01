import type { FundData as Fund, RefreshRun } from "@/db/fundData";
import { dataStatus } from "@/services/dataStatus";
import type { marketStatus } from "@/services/market";
import type { stockListStatus } from "@/services/stockLists";
import { formatDate } from "../format";

// AMFI's official list of yearly costs, for every fund house. It has no fund sizes.
const AMFI_COSTS = "https://www.amfiindia.com/ter-of-mf-schemes";

type Props = {
  names: Map<string, string>;
  funds: Map<string, Fund>;
  lastRefresh: RefreshRun | null;
  stockLists: ReturnType<typeof stockListStatus>;
  similarFunds: ReturnType<typeof marketStatus>;
};

export function FundData({ names, funds, lastRefresh, stockLists, similarFunds }: Props) {
  const sources = dataStatus([...names.keys()], funds, lastRefresh);
  const rows = [...sources.map((row) => ({ ...row, total: names.size })), stockLists, similarFunds];
  const problems = lastRefresh?.problems ?? [];
  return (
    <section className="panel flex flex-col gap-3">
      <h2 className="text-[15px] font-semibold">Fund data</h2>
      <div className="overflow-x-auto">
        <table className="data-table min-w-[680px]">
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Source</th>
              <th scope="col" className="num">
                Funds covered
              </th>
              <th scope="col">As of</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.data}>
                <th scope="row">{row.data}</th>
                <td>{row.source}</td>
                <td className="num">
                  {row.covered} of {row.total}
                </td>
                <td>{row.asOf ? formatDate(row.asOf) : "n/a"}</td>
                <td className={`font-semibold ${row.ok ? "text-on-keep" : "text-on-review"}`}>{row.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sources
        .filter((row) => row.missing.length > 0)
        .map((row) => (
          <p key={row.data} className="text-[13px] text-muted">
            {row.source} has no {row.data.toLowerCase()} for {row.missing.map((code) => names.get(code)).join(", ")}.
            {row.data === "Costs and size" && (
              <>
                {" "}
                <a href={AMFI_COSTS} target="_blank" rel="noreferrer" className="text-link underline">
                  Look up the yearly cost on AMFI&apos;s site
                </a>
              </>
            )}
          </p>
        ))}
      {problems.length > 0 && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-muted">
          {problems.map(({ source, fund, message }, i) => (
            <li key={i}>
              {[source, fund].filter(Boolean).join(", ")}: {message}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
