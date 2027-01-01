import type { ReactNode } from "react";
import type { ExpertMessage, LookupPart } from "@/agent/messages";
import { formatDate, formatPercent, formatPlainPercent, shortFundName } from "../format";
import { VerdictPill } from "./VerdictPill";

/**
 * Generative UI: a component for each tool the expert can use.
 *
 * The model decides which tools to call, and so which of these you see. A tool call arrives as a part
 * of type "tool-" plus the tool's name, and its `state` moves along while it streams:
 *   input-streaming -> input-available -> output-available, or output-error
 * `output` has exactly the type that the tool's `execute` returns, and only exists once the state is
 * "output-available". TypeScript makes you check that first.
 *
 * To add a tool: write it in src/agent/tools.ts, then add a line to STEPS and a case below.
 */
const STEPS: Record<LookupPart["type"], string> = {
  "tool-listFunds": "Listing your funds",
  "tool-getMetrics": "Reading returns and costs",
  "tool-compareWithSimilar": "Comparing with similar funds",
  "tool-getOverlap": "Checking overlap between your funds",
  "tool-getDataFreshness": "Checking how recent the data is",
  "tool-getLastReview": "Reading the last review",
};

const isLookup = (part: ExpertMessage["parts"][number]): part is LookupPart => part.type in STEPS;

/** One line on what is happening now. */
export function currentStep(parts: ExpertMessage["parts"]): string {
  const latest = parts.at(-1);
  if (!latest) return "Starting";
  if (latest.type === "data-notice") return latest.data.text;
  if (isLookup(latest) && latest.state !== "output-available") return STEPS[latest.type];
  return "Working out the answer";
}

export function Lookups({ parts }: { parts: ExpertMessage["parts"] }) {
  return parts.filter(isLookup).map((part) => <Lookup key={part.toolCallId} part={part} />);
}

function Lookup({ part }: { part: LookupPart }) {
  if (part.state !== "output-available") return null; // currentStep says what is going on

  switch (part.type) {
    case "tool-listFunds":
      return null; // only names, which the other lookups repeat

    case "tool-getMetrics":
      return (
        <LookupTable
          title="Returns and costs"
          columns={["1 year", "3 years", "5 years", "Yearly cost", "Volatility", "Largest fall"]}
        >
          {found(part.output).map((fund) => (
            <Row
              key={fund.schemeCode}
              name={fund.name}
              cells={[
                formatPercent(fund.year1),
                formatPercent(fund.year3),
                formatPercent(fund.year5),
                formatPlainPercent(fund.cost),
                formatPlainPercent(fund.volatility),
                formatPlainPercent(fund.largestFall),
              ]}
            />
          ))}
        </LookupTable>
      );

    case "tool-compareWithSimilar":
      return (
        <LookupTable
          title="Compared with similar funds"
          columns={["3 years", "Similar", "5 years", "Similar", "Yearly cost", "Similar"]}
        >
          {found(part.output).map(({ schemeCode, name, year3, year5, cost }) => (
            <Row
              key={schemeCode}
              name={name}
              cells={[
                formatPercent(year3.fund),
                formatPercent(year3.similar),
                formatPercent(year5.fund),
                formatPercent(year5.similar),
                formatPlainPercent(cost.fund),
                formatPlainPercent(cost.similar),
              ]}
            />
          ))}
        </LookupTable>
      );

    case "tool-getOverlap": {
      const funds = found(part.output);
      const pairs = overlapPairs(funds);
      const without = funds.filter((fund) => fund.overlaps.length === 0).map((fund) => shortFundName(fund.name));
      return (
        <LookupBox title="Overlap between your funds">
          <ul className="flex flex-col gap-2 empty:hidden">
            {pairs.map(({ key, names, percent }) => (
              <li key={key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
                <span>{names.map(shortFundName).join(" and ")}</span>
                <span className="font-mono">{percent}%</span>
                <span aria-hidden className="col-span-2 h-1.5 rounded-full bg-track">
                  <span className="block h-full rounded-full bg-chart" style={{ width: `${percent}%` }} />
                </span>
              </li>
            ))}
          </ul>
          {without.length > 0 && (
            <p className="mt-2 text-[13px] text-muted first:mt-0">
              No figure for {without.join(", ")}: no shares in it, or its stock list is missing.
            </p>
          )}
        </LookupBox>
      );
    }

    case "tool-getDataFreshness":
      return (
        <LookupTable title="How recent the data is" columns={["Prices", "Yearly cost", "Stock list"]}>
          {part.output.map((fund) => (
            <Row
              key={fund.schemeCode}
              name={fund.name}
              cells={[fund.prices, fund.cost, fund.stockList].map((date) =>
                date && /^\d{4}-/.test(date) ? formatDate(date) : "None",
              )}
            />
          ))}
        </LookupTable>
      );

    case "tool-getLastReview":
      if (!part.output.verdicts)
        return (
          <LookupBox title="Last review">
            <p className="text-muted">{part.output.message}</p>
          </LookupBox>
        );
      return (
        <LookupBox title={`Review of ${formatDate(part.output.reviewedAt)}`}>
          <ul className="flex flex-col gap-2">
            {part.output.verdicts.map(({ schemeCode, name, verdict }) => (
              <li key={schemeCode} className="flex items-center justify-between gap-3">
                {shortFundName(name)}
                <VerdictPill verdict={verdict} />
              </li>
            ))}
          </ul>
        </LookupBox>
      );
  }
}

/** Leaves out codes the model got wrong. The tool told the model, and it asks again. */
const found = <T extends object>(rows: T[]) =>
  rows.filter((row): row is Exclude<T, { error: string }> => !("error" in row));

/** Each pair once, highest first. The tool lists a pair under both of its funds. */
function overlapPairs(
  funds: { schemeCode: string; name: string; overlaps: { schemeCode: string; name: string; percent: number }[] }[],
) {
  const pairs = new Map(
    funds.flatMap((fund) =>
      fund.overlaps.map((other) => {
        const key = [fund.schemeCode, other.schemeCode].sort().join("-");
        return [key, { key, names: [fund.name, other.name], percent: other.percent }] as const;
      }),
    ),
  );
  return [...pairs.values()].sort((a, b) => b.percent - a.percent).slice(0, 10);
}

function LookupBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-md border border-edge p-3.5">
      <h3 className="text-[13px] font-semibold text-muted">{title}</h3>
      <div className="max-h-80 overflow-auto">{children}</div>
    </div>
  );
}

function LookupTable({ title, columns, children }: { title: string; columns: string[]; children: ReactNode }) {
  return (
    <LookupBox title={title}>
      <table className="data-table min-w-[620px]">
        <thead>
          <tr>
            <th scope="col">Fund</th>
            {columns.map((column, i) => (
              <th key={i} scope="col" className="num">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </LookupBox>
  );
}

function Row({ name, cells }: { name: string; cells: string[] }) {
  return (
    <tr>
      <th scope="row">{shortFundName(name)}</th>
      {cells.map((cell, i) => (
        <td key={i} className="num whitespace-nowrap">
          {cell}
        </td>
      ))}
    </tr>
  );
}
