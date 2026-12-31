import type { Price } from "./returns";

type Held = {
  schemeCode: string;
  quantity: number;
  lastPrice: number;
  investedValue: number;
  currentValue: number;
};
type Upload<H extends Held = Held> = { asOf: string; holdings: H[] };

export type PricesByCode = Map<string, Price[]>;
export type GrowthPoint = { date: string; invested: number; worth: number };

/**
 * What each fund is worth now: units x newest price.
 *
 * The uploaded file has prices too. They count until a newer one is known, so an upload made today
 * is never overruled by last week's price.
 */
export function valueHoldings<H extends Held>(upload: Upload<H>, prices: PricesByCode) {
  const holdings = upload.holdings.map((holding) => valueOn(holding, upload.asOf, prices));
  const dates = holdings.map((holding) => holding.priceDate).sort();
  return { holdings, pricesFrom: dates[0] ?? upload.asOf };
}

/**
 * Invested and worth on every day with a price, from the first upload to now.
 *
 * Each upload says what was held from its date until the next one. A day on which only some funds
 * have a price uses the last known price for the others.
 */
export function growth(uploads: Upload[], prices: PricesByCode): GrowthPoint[] {
  const byDate = new Map(uploads.map((upload) => [upload.asOf, upload])); // the last one for a date wins
  const ordered = [...byDate.values()].sort((a, b) => a.asOf.localeCompare(b.asOf));

  return ordered.flatMap((upload, i) => {
    const until = ordered[i + 1]?.asOf ?? "9999";
    const days = new Set([upload.asOf]);
    for (const { schemeCode } of upload.holdings) {
      for (const { date } of prices.get(schemeCode) ?? []) {
        if (date > upload.asOf && date < until) days.add(date);
      }
    }
    const invested = sum(upload.holdings.map((holding) => holding.investedValue));
    return [...days].sort().map((date) => ({
      date,
      invested,
      worth: sum(upload.holdings.map((h) => valueOn(h, upload.asOf, prices, date).currentValue)),
    }));
  });
}

function valueOn<H extends Held>(holding: H, asOf: string, prices: PricesByCode, day = "9999") {
  const newer = prices
    .get(holding.schemeCode)
    ?.findLast((price) => price.date <= day && price.date > asOf);
  if (!newer) return { ...holding, priceDate: asOf };
  return {
    ...holding,
    lastPrice: newer.nav,
    currentValue: round(holding.quantity * newer.nav),
    priceDate: newer.date,
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
const sum = (numbers: number[]) => round(numbers.reduce((total, n) => total + n, 0));
