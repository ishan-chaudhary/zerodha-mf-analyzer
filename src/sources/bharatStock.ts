import { z } from "zod";
import { addsTo100, shares, titleName, type StockList } from "@/importers/stockLists";
import { get, type SourceOptions } from "./http";

/** https://bharatstockapi.com/reference. The free plan allows 40 requests a day. */
export const BHARAT_STOCK = "BharatStock";
const SITE = "https://bharatstockapi.com";
const PAGE_SIZE = 100; // the most it gives at once

/** Null when you haven't added one. Then the app asks you for files instead. */
export const bharatStockKey = () => process.env.BHARATSTOCK_API_KEY?.trim() || null;

const Schemes = z.object({
  data: z.array(
    z.object({
      scheme_name: z.string(),
      latest_month: z.string(),
      former_names: z.array(z.object({ name: z.string() })).nullish(),
    }),
  ),
});
const Holdings = z.object({
  portfolio_date: z.string().nullable(),
  data: z.array(
    z.object({
      isin: z.string().nullable(),
      company_name: z.string().nullable(),
      instrument_type: z.string().nullable(),
      pct_of_aum: z.number().nullable(),
    }),
  ),
  pagination: z.object({ total_items: z.number(), total_pages: z.number() }),
});

const BAD_KEY = `${BHARAT_STOCK} did not accept your key. Check BHARATSTOCK_API_KEY in your .env file`;
const REFUSALS = {
  401: BAD_KEY,
  403: BAD_KEY,
  429: `${BHARAT_STOCK}'s free plan has no requests left for today. Refresh again tomorrow`,
};

/** Gets stock lists for fund houses whose own sites block downloads. Null means the month isn't out yet. */
export function bharatStockLoader(key: string, options: SourceOptions = {}) {
  const schemes = new Map<string, Promise<z.infer<typeof Schemes>["data"]>>(); // by fund house, to save requests

  async function ask<T>(path: string, query: Record<string, string>, shape: z.ZodType<T>): Promise<T> {
    const read = async (response: Response) => {
      const reply = shape.safeParse(await response.json());
      if (!reply.success) throw new Error(`${BHARAT_STOCK}'s reply has changed, so the app can't read it`);
      return reply.data;
    };
    const answer = await get(`${SITE}${path}?${new URLSearchParams(query)}`, read, {
      ...options,
      tries: 2,
      timeoutMs: 20_000,
      refusals: REFUSALS,
      init: { headers: { "X-API-Key": key }, redirect: "error" }, // a redirect could pass the key to another site
    });
    if (answer === null) throw new Error(`${BHARAT_STOCK} has moved its stock lists`);
    return answer;
  }

  return async (
    fundName: string,
    fundHouse: string,
    month: string,
  ): Promise<(StockList & { source: string }) | null> => {
    if (!schemes.has(fundHouse)) {
      const query = { fund_house: fundHouse, limit: "200" };
      schemes.set(
        fundHouse,
        ask("/v1/mf/portfolios", query, Schemes).then((reply) => reply.data),
      );
    }
    const wanted = comparable(fundName);
    const listed = await schemes.get(fundHouse)!;
    const scheme =
      listed.find((s) => comparable(s.scheme_name) === wanted) ??
      listed.find((s) => s.former_names?.some(({ name }) => comparable(name) === wanted));
    if (!scheme) throw new Error(`${BHARAT_STOCK} does not list ${fundName}`);
    if (scheme.latest_month < month.slice(0, 7)) return null;

    const path = `/v1/mf/portfolios/${encodeURIComponent(scheme.scheme_name)}/holdings`;
    const page = (number: number) =>
      ask(path, { month: month.slice(0, 7), page: String(number), page_size: String(PAGE_SIZE) }, Holdings);
    const first = await page(1);
    const holdings = [...first.data];
    for (let number = 2; number <= first.pagination.total_pages; number++) holdings.push(...(await page(number)).data);

    const reject = (problem: string) =>
      new Error(`${BHARAT_STOCK}'s list of ${fundName} ${problem}, so it was not used`);
    if (first.portfolio_date?.slice(0, 7) !== month.slice(0, 7))
      throw reject(`is for ${first.portfolio_date?.slice(0, 7) ?? "no month"}`);
    const { total_items: total } = first.pagination;
    if (holdings.length !== total) throw reject(`has only ${holdings.length} of ${total} rows`);

    const rows = holdings.map((h) => ({
      isin: h.isin ?? "",
      name: h.company_name ?? "",
      weight: h.pct_of_aum ?? 0,
      future: h.instrument_type === "DERIVATIVE",
    }));
    const { ok, total: percent } = addsTo100(rows);
    if (!ok) throw reject(`has weights that add up to ${Math.round(percent)}%`);
    const stocks = shares(rows);
    if (stocks.length === 0) throw reject("has no shares");
    return { asOf: month, stocks, source: SITE };
  };
}

/** Some names leave out "Fund" at the end. */
const comparable = (name: string) => titleName(name).replace(/fund$/, "");
