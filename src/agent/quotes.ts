import type { Figure, FundFacts } from "@/services/fundFacts";
import type { Metric } from "./choices";

/** One figure behind a verdict or an answer, straight from the facts. */
export type CheckedQuote = {
  metric: Metric;
  value: number;
  comparedWith: "similar funds" | "index fund" | "nothing";
  comparedValue: number | null;
  /** For overlap: the other fund. */
  otherFund: string | null;
  otherName: string | null;
  asOf: string | null;
};
export type FundQuote = CheckedQuote & { schemeCode: string; name: string };

/** Looks a figure up. Null when there is none. */
export function quoteOf(
  fund: FundFacts,
  metric: Metric,
  comparedWith: "similar funds" | "index fund" = "similar funds",
  otherFund: string | null = null,
): FundQuote | null {
  const owner = { schemeCode: fund.schemeCode, name: fund.name };
  if (metric === "overlap") {
    const other = fund.overlaps.find((o) => o.schemeCode === otherFund);
    return other
      ? {
          metric,
          value: other.percent,
          comparedWith: "nothing",
          comparedValue: null,
          otherFund,
          otherName: other.name,
          asOf: other.asOf,
          ...owner,
        }
      : null;
  }
  const figure: Figure = fund.measures[metric];
  if (figure.value === null) return null;
  const wanted = comparedWith === "similar funds" ? figure.similar : figure.indexFund;
  const [label, value] =
    wanted !== null
      ? [comparedWith, wanted]
      : figure.similar !== null
        ? (["similar funds", figure.similar] as const)
        : (["index fund", figure.indexFund] as const);
  return {
    metric,
    value: figure.value,
    comparedWith: value === null ? "nothing" : label,
    comparedValue: value,
    otherFund: null,
    otherName: null,
    asOf: figure.asOf,
    ...owner,
  };
}

/** A verdict belongs to one fund, so its figures needn't name it. */
export const withoutFund = ({
  metric,
  value,
  comparedWith,
  comparedValue,
  otherFund,
  otherName,
  asOf,
}: FundQuote): CheckedQuote => ({
  metric,
  value,
  comparedWith,
  comparedValue,
  otherFund,
  otherName,
  asOf,
});
