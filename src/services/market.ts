import "server-only";
import type { Db } from "mongodb";
import { yearsBefore } from "@/analytics/returns";
import { benchmarkFor, groupOf, median, type FundType } from "@/analytics/similar";
import { getMarket, getSavedCosts, saveCosts, saveMarket, type Market, type MarketFund } from "@/db/market";
import type { RefreshRun } from "@/db/fundData";
import { plain } from "@/importers/stockLists";
import type { Scheme } from "@/sources/amfi";
import { isRefreshDue } from "./dataStatus";
import { fetchCosts, fetchPastPrices, type Costs, type PastPrices } from "@/sources/market";

export const SIMILAR_FUNDS = "Similar funds";

const YEARS = [1, 3, 5] as const;
const MIN_OTHERS = 3; // the middle of one or two funds says little

export type MarketDeps = {
  loadPastPrices?: (isoDate: string) => Promise<PastPrices>;
  loadCosts?: (month: string) => Promise<Costs>;
};

type UpdateOptions = MarketDeps & {
  db: Db;
  schemes: Scheme[];
  report: (source: string, fund: string | null, error: unknown) => void;
  now: Date;
};

/**
 * Works out the returns and costs of every Direct Growth plan. AMFI's list has today's prices, and
 * one download per past date has everyone's price back then, so four downloads cover all of India.
 */
export async function updateMarket({
  db,
  schemes,
  report,
  now,
  loadPastPrices = (date) => fetchPastPrices(date),
  loadCosts = (month) => fetchCosts(month),
}: UpdateOptions): Promise<void> {
  const asOf = schemes
    .map((scheme) => scheme.navDate)
    .sort()
    .at(-1);
  if (!asOf) return;
  const weekBefore = new Date(Date.parse(asOf) - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const plans = schemes.filter((s) => s.plan === "direct" && s.isGrowth && s.navDate > weekBefore); // older ones have closed

  const costs = await latestCosts();
  let past: PastPrices[];
  try {
    past = await Promise.all(YEARS.map((years) => loadPastPrices(yearsBefore(asOf, years))));
  } catch (error) {
    report(SIMILAR_FUNDS, null, error);
    return;
  }

  const funds = plans.map(({ schemeCode, name, category, nav }): MarketFund => {
    // The same sum as yearlyReturn() does for your own funds: (price now / price then) ^ (1 / years) - 1
    const [year1, year3, year5] = YEARS.map((years, i) => {
      const then = past[i].navs.get(schemeCode);
      return then ? Math.round(((nav / then) ** (1 / years) - 1) * 10_000) / 100 : null;
    });
    const cost = costs.get(plain(name));
    return { schemeCode, name, category, year1, year3, year5, cost: cost?.cost ?? null, costDate: cost?.date ?? null };
  });
  await saveMarket(db, { asOf, funds });

  async function latestCosts(): Promise<Costs> {
    const month = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 0)).toISOString().slice(0, 7); // the last full one
    const saved = await getSavedCosts(db);
    const asMap = (list: [string, number, string][]): Costs =>
      new Map(list.map(([name, cost, date]) => [name, { cost, date }]));
    if (saved?.month === month) return asMap(saved.costs);
    try {
      const fresh = await loadCosts(month);
      await saveCosts(db, { month, costs: [...fresh].map(([name, { cost, date }]) => [name, cost, date]) });
      return fresh;
    } catch (error) {
      report(SIMILAR_FUNDS, null, error);
      return asMap(saved?.costs ?? []);
    }
  }
}

type Measure = "year1" | "year3" | "year5" | "cost";
export type Comparison = {
  label: string;
  type: FundType;
  /** The middle value of the other funds, and how many there are. Null when there are under three. */
  similar: Record<Measure, { value: number | null; count: number }>;
  benchmark: MarketFund | null;
};

/** Null for a fund that isn't on the list or has no fair comparison. */
export function compareWithSimilar({ funds }: Market, schemeCode: string): Comparison | null {
  const fund = funds.find((f) => f.schemeCode === schemeCode);
  const group = fund && groupOf(fund);
  if (!group) return null;

  const others = funds.filter((f) => f.schemeCode !== schemeCode && groupOf(f)?.key === group.key);
  const middle = (measure: Measure) => {
    const values = others.flatMap((f) => f[measure] ?? []);
    return { value: values.length >= MIN_OTHERS ? median(values) : null, count: values.length };
  };
  const benchmark = benchmarkFor(group);
  return {
    label: group.label,
    type: group.type,
    similar: { year1: middle("year1"), year3: middle("year3"), year5: middle("year5"), cost: middle("cost") },
    benchmark: funds.find((f) => f.schemeCode === benchmark) ?? null,
  };
}

/** The official costs of some funds, by scheme code. */
export async function officialCosts(db: Db): Promise<Map<string, { cost: number; date: string }>> {
  const market = await getMarket(db);
  return new Map(
    market?.funds.flatMap((f) =>
      f.cost && f.costDate ? [[f.schemeCode, { cost: f.cost, date: f.costDate }] as const] : [],
    ),
  );
}

/** The similar funds line of the Data page, in the same shape as the others from dataStatus. */
export function marketStatus(codes: string[], market: Market | null, run: RefreshRun | null, now = new Date()) {
  const compared = codes.filter((code) => {
    const similar = market && compareWithSimilar(market, code)?.similar;
    return similar && Object.values(similar).some(({ value }) => value !== null);
  });
  let status = "Up to date";
  if (!run || !market) status = "Not refreshed yet";
  if (run?.problems.some((problem) => problem.source === SIMILAR_FUNDS)) status = "Last refresh failed";
  else if (market && isRefreshDue(run, now)) status = "Refresh due";
  return {
    data: SIMILAR_FUNDS,
    source: "AMFI",
    covered: compared.length,
    total: codes.length,
    asOf: market?.asOf ?? null,
    status,
    ok: status === "Up to date",
  };
}
