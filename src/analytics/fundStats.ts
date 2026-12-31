import { largestFall, volatility, yearlyReturn, type Price } from "./returns";

/**
 * Returns and risk of one fund. Only for Growth plans: a dividend plan's price drops at every
 * payout, which would look like a loss.
 */
export function fundStats(data?: { prices: Price[]; isGrowth?: boolean }) {
  const prices = data?.isGrowth ? data.prices : [];
  return {
    year1: yearlyReturn(prices, 1),
    year3: yearlyReturn(prices, 3),
    year5: yearlyReturn(prices, 5),
    volatility: volatility(prices),
    largestFall: largestFall(prices),
  };
}
