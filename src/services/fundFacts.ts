import "server-only";
import type { Db } from "mongodb";
import { fundStats } from "@/analytics/fundStats";
import { valueHoldings } from "@/analytics/growth";
import { overlap } from "@/analytics/overlap";
import { groupOf, type FundType } from "@/analytics/similar";
import { getFundData, type FundData } from "@/db/fundData";
import { getMarket, type Market } from "@/db/market";
import { latestSnapshot } from "@/db/snapshots";
import { compareWithSimilar } from "./market";

/** Everything the expert may quote about a fund, apart from its overlaps. All but `history` are percentages. */
export const MEASURES = ["year1", "year3", "year5", "cost", "volatility", "largestFall", "share", "history"] as const;
export type Measure = (typeof MEASURES)[number];

export type Figure = {
  value: number | null;
  /** The middle value of similar funds. */
  similar: number | null;
  indexFund: number | null;
  /** YYYY-MM-DD */
  asOf: string | null;
};

/**
 * All the expert knows about one fund. This is what Gemini gets to see, so it holds no rupee
 * amounts and no units: `share` is the fund's part of your portfolio in percent.
 */
export type FundFacts = {
  schemeCode: string;
  name: string;
  type: FundType | "other";
  /** What the similar funds are, such as "flexi cap funds". */
  similarFunds: string | null;
  indexFund: string | null;
  measures: Record<Measure, Figure>;
  /** Highest first. */
  overlaps: { schemeCode: string; name: string; percent: number; asOf: string }[];
  notes: string[];
};

type Held = { schemeCode: string; fundName: string; category: string; currentValue: number };
type Sources = { holdings: Held[]; funds: Map<string, FundData>; market: Market | null };

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS_APART = 7;

export function buildFacts({ holdings, funds, market }: Sources): FundFacts[] {
  const total = holdings.reduce((sum, h) => sum + h.currentValue, 0);
  const held = [...Map.groupBy(holdings, (h) => h.schemeCode).values()].map((rows) => ({
    ...rows[0],
    share: total > 0 ? (rows.reduce((sum, h) => sum + h.currentValue, 0) / total) * 100 : 0,
  }));

  return held.map(({ schemeCode, fundName, category, share }) => {
    const data = funds.get(schemeCode);
    const stats = fundStats(data);
    const comparison = market && compareWithSimilar(market, schemeCode);
    const daysApart = market && stats.upTo ? Math.abs(Date.parse(stats.upTo) - Date.parse(market.asOf)) / DAY_MS : 0;
    const sameTime = daysApart <= MAX_DAYS_APART; // returns up to different days can't be compared

    const returns = (measure: "year1" | "year3" | "year5"): Figure => ({
      value: stats[measure],
      similar: (sameTime && comparison?.similar[measure].value) || null,
      indexFund: (sameTime && comparison?.benchmark?.[measure]) || null,
      asOf: stats.upTo,
    });
    const alone = (value: number | null, asOf: string | null): Figure => ({ value, similar: null, indexFund: null, asOf });

    const notes: string[] = [];
    if (/elss/i.test(category)) {
      notes.push("Tax saving fund: each purchase is locked in for 3 years. Your purchase dates are not known here, so check what you can sell.");
    }
    if (data?.isGrowth === false) notes.push("Returns can't be worked out, because this is not a Growth plan.");
    if (comparison && !sameTime) notes.push("The data on similar funds is out of date. A refresh on the Data page fixes that.");

    return {
      schemeCode,
      name: fundName,
      type: comparison?.type ?? groupOf({ category, name: fundName })?.type ?? "other",
      similarFunds: comparison?.label ?? null,
      indexFund: comparison?.benchmark?.name ?? null,
      measures: {
        year1: returns("year1"),
        year3: returns("year3"),
        year5: returns("year5"),
        cost: {
          value: data?.details?.expenseRatio ?? null,
          similar: comparison?.similar.cost.value ?? null,
          indexFund: comparison?.benchmark?.cost ?? null,
          asOf: data?.details?.expenseRatioDate ?? null,
        },
        volatility: alone(stats.volatility, stats.upTo),
        largestFall: alone(stats.largestFall, stats.upTo),
        share: alone(Math.round(share * 10) / 10, stats.upTo),
        history: alone(yearsOfPrices(data), stats.upTo),
      },
      overlaps: held
        .flatMap((other) => {
          const [mine, theirs] = [data?.stockList, funds.get(other.schemeCode)?.stockList];
          if (other.schemeCode === schemeCode || !mine?.stocks.length || !theirs?.stocks.length) return [];
          const percent = Math.round(overlap(mine.stocks, theirs.stocks).percent);
          return [{ schemeCode: other.schemeCode, name: other.fundName, percent, asOf: [mine.asOf, theirs.asOf].sort()[0] }];
        })
        .sort((a, b) => b.percent - a.percent),
      notes,
    };
  });
}

/** How long the fund has had a price. Rounded down, so 2.96 years never reads as 3. */
function yearsOfPrices(data?: FundData): number | null {
  const [first, last] = [data?.prices[0], data?.prices.at(-1)];
  return first && last ? Math.floor((Date.parse(last.date) - Date.parse(first.date)) / DAY_MS / 36.5) / 10 : null;
}

/** The facts about the funds you hold now, at the newest prices. Empty before the first upload. */
export async function loadFacts(db: Db): Promise<FundFacts[]> {
  const latest = await latestSnapshot(db);
  if (!latest) return [];
  const [funds, market] = await Promise.all([
    getFundData(db, latest.holdings.map((h) => h.schemeCode)),
    getMarket(db),
  ]);
  const prices = new Map([...funds].map(([code, fund]) => [code, fund.prices]));
  return buildFacts({ holdings: valueHoldings(latest, prices), funds, market });
}
