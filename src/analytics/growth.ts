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
 * The uploaded file has prices too. They count until a newer one is known (see valueOn).
 */
export function valueHoldings<H extends Held>(upload: Upload<H>, prices: PricesByCode) {
  return upload.holdings.map((holding) => valueOn(holding, upload.asOf, prices));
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

/**
 * Values a holding on one day, with the last price known by then.
 *
 * The file doesn't say which day its prices are from. A price is only published in the evening, so a
 * file exported on Monday holds Friday's price at best. A published price counts instead when it is
 * - from the last weekday before the upload, or later, or
 * - later than the day the file's price was published, when that day is in the history.
 * Otherwise the file's price stands, with its real date if known.
 */
function valueOn<H extends Held>(holding: H, asOf: string, prices: PricesByCode, day = "9999") {
  const published = prices.get(holding.schemeCode) ?? [];
  const earliest = new Date(Date.parse(asOf) - 14 * DAY_MS).toISOString().slice(0, 10);
  const same = published.findLast(
    ({ date, nav }) => date <= asOf && date >= earliest && Math.abs(nav - holding.lastPrice) <= 0.006,
  );
  const newestInFile = weekdayBefore(asOf);
  const latest = published.findLast(
    ({ date }) => date <= day && (date >= newestInFile || (same !== undefined && date > same.date)),
  );

  if (latest) {
    const currentValue = round(holding.quantity * latest.nav);
    return { ...holding, lastPrice: latest.nav, currentValue, priceDate: latest.date, fromFile: false };
  }
  return { ...holding, priceDate: same?.date ?? asOf, fromFile: !same };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function weekdayBefore(date: string): string {
  const weekday = new Date(date).getUTCDay(); // 0 is Sunday
  const back = weekday === 1 ? 3 : weekday === 0 ? 2 : 1;
  return new Date(Date.parse(date) - back * DAY_MS).toISOString().slice(0, 10);
}

const round = (n: number) => Math.round(n * 100) / 100;
const sum = (numbers: number[]) => round(numbers.reduce((total, n) => total + n, 0));
