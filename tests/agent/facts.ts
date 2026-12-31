import type { FundFacts, Measure } from "@/services/fundFacts";

/** Invented facts of one fund. `changes` is [value, similar funds, index fund] per measure. */
export function facts(schemeCode: string, changes: Partial<Record<Measure, (number | null)[]>> = {}, rest: Partial<FundFacts> = {}): FundFacts {
  const defaults: Record<Measure, (number | null)[]> = {
    year1: [4.2, 5], year3: [15.53, 14.1, 13], year5: [17.2, 16, 15.5], cost: [0.7, 0.9],
    volatility: [14.4], largestFall: [-19.6], share: [12.5], history: [9.5],
  };
  const measures = Object.fromEntries(
    Object.entries({ ...defaults, ...changes }).map(([key, [value, similar, indexFund]]) => [
      key, { value: value ?? null, similar: similar ?? null, indexFund: indexFund ?? null, asOf: "2026-12-30" },
    ]),
  ) as FundFacts["measures"];
  return {
    schemeCode, name: `Alpha Nifty 250 Fund ${schemeCode}`, type: "equity", similarFunds: "flexi cap funds", indexFund: "Beta Nifty 500 Index Fund",
    measures, overlaps: [], notes: [], ...rest,
  };
}
