import type { Stock } from "@/importers/stockLists";

/** From this percentage, two funds do much the same job. */
export const HIGH_OVERLAP = 50;

export type SharedStock = { isin: string; name: string; a: number; b: number; shared: number };

/**
 * How much of two funds is invested in the same stocks, in percent.
 *
 *   overlap = for each stock both funds hold, take the smaller of its two weights, and add those up
 *
 * Example: fund A has 8% in Stock X and 5% in Stock Y. Fund B has 9% in X and 3% in Y. They share
 * 8% (of X) and 3% (of Y), so the overlap is 11%: that much of your money does the same job twice.
 *
 * Stocks are matched by ISIN, because fund houses spell company names differently.
 */
export function overlap(a: Stock[], b: Stock[]): { percent: number; shared: SharedStock[] } {
  const inB = new Map(b.map((stock) => [stock.isin, stock.weight]));
  const shared = a
    .flatMap(({ isin, name, weight }) => {
      const other = inB.get(isin);
      return other === undefined ? [] : [{ isin, name, a: weight, b: other, shared: Math.min(weight, other) }];
    })
    .sort((x, y) => y.shared - x.shared);
  return { percent: round(shared.reduce((sum, stock) => sum + stock.shared, 0)), shared };
}

/**
 * Your largest stocks when all funds are put together.
 *
 *   worth of a stock = for each fund, your money in the fund x the stock's weight in it, added up
 *
 * Example: 1,000 in a fund with 5% in Stock X, and 3,000 in another fund with 5% in X. That is
 * 50 + 150 = 200 in X. In a portfolio of 5,000 it is 4%.
 */
export function largestStocks(funds: { name: string; worth: number; stocks: Stock[] }[], portfolioWorth: number) {
  const byIsin = new Map<string, { isin: string; name: string; worth: number; heldBy: string[] }>();
  for (const fund of funds) {
    for (const { isin, name, weight } of fund.stocks) {
      const seen = byIsin.get(isin) ?? { isin, name, worth: 0, heldBy: [] };
      byIsin.set(isin, {
        ...seen,
        worth: seen.worth + (fund.worth * weight) / 100,
        heldBy: [...seen.heldBy, fund.name],
      });
    }
  }
  return [...byIsin.values()]
    .sort((x, y) => y.worth - x.worth)
    .map((stock) => ({
      ...stock,
      worth: round(stock.worth),
      percent: portfolioWorth > 0 ? round((stock.worth / portfolioWorth) * 100) : 0,
    }));
}

const round = (n: number) => Math.round(n * 100) / 100;
