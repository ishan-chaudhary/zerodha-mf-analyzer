/** The price of one unit (NAV) on one day. Lists of these are always oldest first. */
export type Price = {
  /** YYYY-MM-DD */
  date: string;
  nav: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const TRADING_DAYS = 252; // in a year, roughly
const MAX_GAP_DAYS = 10; // long enough for holidays, short enough to notice missing prices

/**
 * How much the fund grew per year, in percent, over the last `years` years. This is called CAGR.
 *
 *   yearly return = (price now / price then) ^ (1 / years) - 1
 *
 * Example: 100 became 121 in two years. 121 / 100 = 1.21, and the square root of 1.21 is 1.10, so
 * it grew 10% a year. (Not 21 / 2 = 10.5%: in the second year, the first year's gain grew too.)
 *
 * Returns null if the fund is younger than that. It measures the fund, not your own purchases, and
 * it is only right for Growth plans: a dividend plan's price drops each time it pays out.
 */
export function yearlyReturn(prices: Price[], years: number): number | null {
  const end = prices.at(-1);
  if (!end) return null;

  const target = yearsBefore(end.date, years);
  const start = prices.findLast((price) => price.date <= target);
  if (!start || daysBetween(start.date, target) > MAX_GAP_DAYS) return null;
  return round(((end.nav / start.nav) ** (1 / years) - 1) * 100);
}

/**
 * How bumpy the ride was, in percent a year: the typical size of a daily move, scaled up to a year.
 *
 *   volatility = standard deviation of daily moves x square root of 252 trading days
 *
 * Example: a fund that typically moves 1% a day has a volatility of about 1% x 15.9 = 16%. Large
 * equity funds are often near 12 to 16%, and short-term debt funds near 1%.
 */
export function volatility(prices: Price[], years = 3): number | null {
  const recent = lastYears(prices, years);
  if (!recent) return null;

  const moves = recent.slice(1).map((price, i) => Math.log(price.nav / recent[i].nav));
  const average = moves.reduce((sum, move) => sum + move, 0) / moves.length;
  const variance = moves.reduce((sum, move) => sum + (move - average) ** 2, 0) / (moves.length - 1);
  return round(Math.sqrt(variance * TRADING_DAYS) * 100);
}

/**
 * The worst drop from a high point to a later low point, in percent.
 *
 * Example: the price goes 100, 120, 90, 130. The worst drop is from 120 to 90, which is -25%, even
 * though the fund ended higher than it began.
 */
export function largestFall(prices: Price[], years = 3): number | null {
  const recent = lastYears(prices, years);
  if (!recent) return null;

  let peak = 0;
  let worst = 0;
  for (const { nav } of recent) {
    peak = Math.max(peak, nav);
    worst = Math.min(worst, nav / peak - 1);
  }
  return round(worst * 100);
}

/** The prices of the last few years, or null when there is less than a year of them. */
function lastYears(prices: Price[], years: number): Price[] | null {
  const end = prices.at(-1);
  if (!end || prices[0].date > yearsBefore(end.date, 1)) return null;
  const from = yearsBefore(end.date, years);
  return prices.filter((price) => price.date >= from);
}

/** The same day some years earlier. 29 February becomes 28 February. */
export function yearsBefore(isoDate: string, years: number): string {
  const date = `${Number(isoDate.slice(0, 4)) - years}${isoDate.slice(4)}`;
  const isReal = new Date(date).toISOString().startsWith(date);
  return isReal ? date : date.replace("-02-29", "-02-28");
}

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
const round = (n: number) => Math.round(n * 100) / 100 || 0; // `|| 0` turns -0 into 0
