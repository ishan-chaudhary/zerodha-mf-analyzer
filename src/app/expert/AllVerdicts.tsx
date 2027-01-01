import Link from "next/link";
import type { SavedVerdict } from "@/db/reviews";
import { formatPercent, formatPlainPercent, shortFundName } from "../format";
import { VerdictPill } from "./VerdictPill";

/** Every fund of the last review in one table. */
export function AllVerdicts({ verdicts }: { verdicts: SavedVerdict[] }) {
  const returns = (value: number | null, history: number | null, years: number) =>
    value === null && history !== null && history < years ? "Too new" : formatPercent(value);
  return (
    <section className="panel flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold">All verdicts</h2>
      <div className="overflow-x-auto">
        <table className="data-table min-w-[860px]">
          <thead>
            <tr>
              <th scope="col">Fund</th>
              <th scope="col" className="num">
                3 years
              </th>
              <th scope="col" className="num">
                Similar
              </th>
              <th scope="col" className="num">
                5 years
              </th>
              <th scope="col" className="num">
                Similar
              </th>
              <th scope="col" className="num">
                Yearly cost
              </th>
              <th scope="col" className="num">
                Similar
              </th>
              <th scope="col">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {verdicts.map(({ schemeCode, name, verdict, summary, facts: { measures, similarFunds } }) => (
              <tr key={schemeCode}>
                <th scope="row">
                  <Link href={`/funds/${schemeCode}`} className="hover:text-link hover:underline">
                    {shortFundName(name)}
                  </Link>
                  <div className="text-xs font-normal text-muted">
                    {similarFunds ? `Similar: ${similarFunds}` : "No similar funds to compare"}
                  </div>
                  {verdict === "keep" && <div className="max-w-[46ch] text-xs font-normal text-muted">{summary}</div>}
                </th>
                <td className="num">{returns(measures.year3.value, measures.history.value, 3)}</td>
                <td className="num text-muted">{formatPercent(measures.year3.similar)}</td>
                <td className="num">{returns(measures.year5.value, measures.history.value, 5)}</td>
                <td className="num text-muted">{formatPercent(measures.year5.similar)}</td>
                <td className="num">{formatPlainPercent(measures.cost.value)}</td>
                <td className="num text-muted">{formatPlainPercent(measures.cost.similar)}</td>
                <td>
                  <VerdictPill verdict={verdict} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[13px] text-muted">
        Returns are per year. Similar is the middle value of similar funds: half did better, half did worse. n/a means
        fewer than three of them have a figure.
      </p>
    </section>
  );
}
