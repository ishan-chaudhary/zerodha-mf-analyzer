import { HIGH_OVERLAP } from "@/analytics/overlap";
import type { FundFacts } from "@/services/fundFacts";
import { VERDICTS, type Metric, type Verdict } from "./choices";

export type Standing = "ahead" | "behind" | "about the same" | "cheaper" | "dearer";

/**
 * How a figure compares with another. Small gaps don't count: half a percentage point a year for
 * returns, 0.1 for cost. Without that, half of all index funds would be "behind", because they all
 * return nearly the same.
 */
export function standing(metric: "year1" | "year3" | "year5" | "cost", value: number, other: number): Standing {
  const [gap, enough] = [value - other, metric === "cost" ? 0.1 : 0.5];
  if (Math.abs(gap) < enough - 1e-9) return "about the same";
  if (metric === "cost") return gap > 0 ? "dearer" : "cheaper";
  return gap > 0 ? "ahead" : "behind";
}

export const isComparable = (metric: Metric): metric is "year1" | "year3" | "year5" | "cost" =>
  metric === "year1" || metric === "year3" || metric === "year5" || metric === "cost";
export const highOverlaps = (fund: FundFacts) => fund.overlaps.filter((other) => other.percent >= HIGH_OVERLAP);

/** Behind in each of the 3 and 5 year periods that there is a figure for. */
export function isBehind({ measures: { year3, year5 } }: FundFacts, against: "similar" | "indexFund"): boolean {
  const compared = (["year3", "year5"] as const).flatMap((metric) => {
    const figure = { year3, year5 }[metric];
    const other = figure[against];
    return figure.value === null || other === null ? [] : [standing(metric, figure.value, other)];
  });
  return compared.length > 0 && compared.every((result) => result === "behind");
}

export const isDearer = ({ measures: { cost } }: FundFacts) =>
  cost.value !== null && cost.similar !== null && standing("cost", cost.value, cost.similar) === "dearer";

/** The verdicts that fit the facts. The model picks one of these. */
export function possibleVerdicts(fund: FundFacts): Verdict[] {
  const { year3 } = fund.measures;
  const overlapping = highOverlaps(fund).length > 0;
  if (year3.value === null) return overlapping ? ["watch", "review", "not enough data"] : ["watch", "not enough data"];
  const behind = isBehind(fund, "similar");
  return VERDICTS.filter((verdict) => {
    if (verdict === "keep") return !overlapping && !behind;
    if (verdict === "review") return overlapping || behind || isBehind(fund, "indexFund") || isDearer(fund);
    if (verdict === "not enough data") return year3.similar === null;
    return true;
  });
}
