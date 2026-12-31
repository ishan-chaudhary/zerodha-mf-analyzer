import type { FundData as Fund, RefreshRun } from "@/db/fundData";
import { dataStatus } from "@/services/dataStatus";
import { formatDate } from "../format";

type Props = { codes: string[]; funds: Map<string, Fund>; lastRefresh: RefreshRun | null };

export function FundData({ codes, funds, lastRefresh }: Props) {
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
              <th scope="col" className="num">Funds covered</th>
              <th scope="col">As of</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {dataStatus(codes, funds, lastRefresh).map((row) => (
              <tr key={row.data}>
                <th scope="row">{row.data}</th>
                <td>{row.source}</td>
                <td className="num">{row.covered} of {codes.length}</td>
                <td>{row.asOf ? formatDate(row.asOf) : "n/a"}</td>
                <td className={`font-semibold ${row.ok ? "text-on-keep" : "text-on-review"}`}>{row.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {problems.length > 0 && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-muted">
          {problems.map(({ source, fund, message }, i) => (
            <li key={i}>{[source, fund].filter(Boolean).join(", ")}: {message}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
