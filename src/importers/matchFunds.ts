import type { Scheme } from "@/sources/amfi";
import type { Holding } from "./holdings";

export type Match = { status: "matched"; scheme: Scheme } | { status: "choose"; candidates: Scheme[] };

const MAX_CANDIDATES = 5;
const MAX_SEARCH_RESULTS = 30;

/**
 * Finds the official AMFI plan for a holding. Zerodha's file has only a fund name and a price, and
 * Zerodha sells only Direct plans, so we look among the Direct Growth ones. When there is any doubt
 * we return candidates and let the user choose.
 */
export function matchFund(holding: Holding, schemes: Scheme[]): Match {
  if (holding.isin) {
    const scheme = schemes.find((s) => s.isin === holding.isin);
    if (scheme) return { status: "matched", scheme };
  }

  const options = schemes.filter((s) => s.plan === "direct" && s.isGrowth);
  const wanted = words(holding.fundName);
  const sameName = options.filter((s) => words(s.name).join(" ") === wanted.join(" "));

  if (!holding.isin) {
    // The price may be a few days older than AMFI's, so one name match only has to be close.
    if (sameName.length === 1 && Math.abs(sameName[0].nav / holding.lastPrice - 1) <= 0.05) {
      return { status: "matched", scheme: sameName[0] };
    }
    // Several plans can share a name. Then only the exact price can tell them apart.
    const samePrice = sameName.filter((s) => Math.abs(s.nav - holding.lastPrice) <= 0.006);
    if (sameName.length > 1 && samePrice.length === 1) return { status: "matched", scheme: samePrice[0] };
  }

  if (sameName.length > 0) return { status: "choose", candidates: sameName.slice(0, MAX_CANDIDATES) };
  return { status: "choose", candidates: closestNames(wanted, options) };
}

/**
 * Finds plans of any kind by words from their name, fund house, plan or option, for funds that
 * matchFund could not place. "parag flex" finds Parag Parikh Flexi Cap Fund.
 */
export function searchSchemes(query: string, schemes: Scheme[]): Scheme[] {
  const wanted = words(query);
  if (wanted.length === 0) return [];
  const isDirect = (s: Scheme) => Number(s.plan === "direct");
  return schemes
    .filter((s) => {
      const text = words(`${s.name} ${s.fundHouse} ${s.plan} ${s.option}`);
      return wanted.every((word) => text.some((other) => other.startsWith(word)));
    })
    .sort((a, b) => isDirect(b) - isDirect(a))
    .slice(0, MAX_SEARCH_RESULTS);
}

const words = (name: string) => name.toLowerCase().match(/[a-z0-9]+/g) ?? [];

function closestNames(wanted: string[], options: Scheme[]): Scheme[] {
  const target = new Set(wanted.filter((word) => word !== "fund"));
  return options
    .map((scheme) => {
      const name = new Set(words(scheme.name).filter((word) => word !== "fund"));
      const shared = [...name].filter((word) => target.has(word)).length;
      return { scheme, score: shared / Math.max(target.size + name.size - shared, 1) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATES)
    .map(({ scheme }) => scheme);
}
