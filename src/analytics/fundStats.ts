import { largestFall, volatility, yearlyReturn, yearsBefore, type Price } from "./returns";

const RISK_YEARS = 3;

/**
 * Returns and risk of one fund. Only for Growth plans: a dividend plan's price drops at every
 * payout, which would look like a loss.
 */
export function fundStats(data?: { prices: Price[]; isGrowth?: boolean }) {
  const prices = data?.isGrowth ? data.prices : [];
  const upTo = prices.at(-1)?.date ?? null;
  return {
    year1: yearlyReturn(prices, 1),
    year3: yearlyReturn(prices, 3),
    year5: yearlyReturn(prices, 5),
    volatility: volatility(prices, RISK_YEARS),
    largestFall: largestFall(prices, RISK_YEARS),
    /** The days the risk figures cover. Returns also end on `upTo`. */
    from: prices.find((price) => upTo && price.date >= yearsBefore(upTo, RISK_YEARS))?.date ?? null,
    upTo,
  };
}
