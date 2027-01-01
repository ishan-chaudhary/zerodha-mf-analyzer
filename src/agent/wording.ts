import { shortFundName } from "@/app/format";
import type { Metric } from "./choices";
import { standing, type Standing } from "./judge";
import type { FundQuote } from "./quotes";

/** How figures become English. Nothing here decides anything: see judge.ts for that. */
export const NOUNS: Record<Exclude<Metric, "overlap">, { noun: string; most: string; least: string }> = {
  year1: { noun: "1 year return", most: "highest", least: "lowest" },
  year3: { noun: "3 year return", most: "highest", least: "lowest" },
  year5: { noun: "5 year return", most: "highest", least: "lowest" },
  cost: { noun: "yearly cost", most: "highest", least: "lowest" },
  volatility: { noun: "volatility", most: "highest", least: "lowest" },
  largestFall: { noun: "fall in the last 3 years", most: "largest", least: "smallest" },
  share: { noun: "share of your portfolio", most: "largest", least: "smallest" },
  history: { noun: "price history", most: "longest", least: "shortest" },
};

export function superlative(metric: Exclude<Metric, "overlap">, kind: "highest" | "lowest", plural: boolean): string {
  if (metric === "cost") return `${plural ? "cost" : "costs"} the ${kind === "highest" ? "most" : "least"}`;
  const { noun, most, least } = NOUNS[metric];
  return `${plural ? "have" : "has"} the ${kind === "highest" ? most : least} ${noun}`;
}

/** 15.53 -> "15.53% a year", with the sign and unit that fit the metric. */
export function show(metric: Exclude<Metric, "overlap">, value: number): string {
  if (metric === "history") return `${value} years`;
  if (metric === "share") return `${value.toFixed(1)}%`;
  return `${value.toFixed(2)}%${["year3", "year5", "cost"].includes(metric) ? " a year" : ""}`;
}

export const years = (metric: "year1" | "year3" | "year5") =>
  metric === "year1" ? "1 year" : `${metric.slice(4)} years`;

/** One figure as a sentence: "Beta costs 1.20% a year, dearer than similar funds (0.90%)." */
export function sentence(quote: FundQuote): string {
  const { metric, value, comparedWith, comparedValue } = quote;
  const name = nameOf(quote);
  switch (metric) {
    case "overlap":
      return "";
    case "volatility":
      return `${name} has a volatility of ${show(metric, value)}.`;
    case "largestFall":
      return `${name} fell ${Math.abs(value).toFixed(2)}% at its worst in the last 3 years.`;
    case "share":
      return `${name} is ${show(metric, value)} of your portfolio.`;
    case "history":
      return `${name} has ${value} years of prices.`;
    default: {
      const whom = comparedWith === "index fund" ? "the index fund" : "similar funds";
      const compared =
        comparedValue === null
          ? ""
          : `, ${than(standing(metric, value, comparedValue), whom)} (${comparedValue.toFixed(2)}%)`;
      return metric === "cost"
        ? `${name} costs ${show(metric, value)}${compared}.`
        : `${name} returned ${show(metric, value)} over ${years(metric)}${compared}.`;
    }
  }
}

export const than = (result: Standing, whom: string) =>
  ({
    ahead: `ahead of ${whom}`,
    behind: `behind ${whom}`,
    "about the same": `about the same as ${whom}`,
    cheaper: `cheaper than ${whom}`,
    dearer: `dearer than ${whom}`,
  })[result];
export const nameOf = ({ name }: { name: string }) => shortFundName(name);
export const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
export const list = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
