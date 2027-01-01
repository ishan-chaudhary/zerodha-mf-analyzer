import type { CheckedQuote } from "@/agent/quotes";
import { formatDate, shortFundName } from "../format";

const LABELS: Record<CheckedQuote["metric"], string> = {
  year1: "1 year return",
  year3: "3 year return",
  year5: "5 year return",
  cost: "Yearly cost",
  volatility: "Volatility",
  largestFall: "Largest fall",
  share: "Share of portfolio",
  history: "Price history",
  overlap: "Overlap",
};

const figure = ({ metric }: CheckedQuote, value: number) => {
  if (metric === "history") return `${value} years`;
  if (metric === "overlap") return `${value}%`;
  return `${value.toFixed(metric === "share" ? 1 : 2)}%`;
};

function comparison(quote: CheckedQuote): string {
  if (quote.metric === "overlap") return "High from 50%";
  if (quote.comparedValue === null) return "";
  return `${quote.comparedWith === "similar funds" ? "Similar funds" : "Index fund"} ${figure(quote, quote.comparedValue)}`;
}

/** The checked figures behind a verdict or an answer. */
export function Figures({ quotes }: { quotes: (CheckedQuote & { name?: string })[] }) {
  if (quotes.length === 0) return null;
  const withFund = quotes.some((quote) => quote.name);
  return (
    <div className="overflow-x-auto">
      <table className="data-table min-w-[330px]">
        <thead>
          <tr>
            {withFund && <th scope="col">Fund</th>}
            <th scope="col">Measure</th>
            <th scope="col" className="num">
              This fund
            </th>
            <th scope="col" className="num">
              Compared with
            </th>
            <th scope="col" className="num">
              As of
            </th>
          </tr>
        </thead>
        <tbody>
          {quotes.map((quote, i) => (
            <tr key={i}>
              {withFund && <td>{shortFundName(quote.name ?? "")}</td>}
              <th scope="row">
                {LABELS[quote.metric]}
                {quote.otherName && ` with ${shortFundName(quote.otherName)}`}
              </th>
              <td className="num">{figure(quote, quote.value)}</td>
              <td className="num">{comparison(quote)}</td>
              <td className="num whitespace-nowrap text-muted">{quote.asOf && formatDate(quote.asOf)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
