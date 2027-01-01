const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const shortNumber = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatRupees = (n: number) => rupees.format(n);
export const formatNumber = (n: number) => number.format(n);
export const formatGain = (n: number) => `${n > 0 ? "+" : ""}${formatRupees(n)}`;
export const formatDate = (isoDate: string) => date.format(new Date(isoDate));

export function formatPercent(n: number | null): string {
  if (n === null) return "n/a";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

/** For figures that are not a gain or a loss, such as a cost: no plus sign. */
export const formatPlainPercent = (n: number | null | undefined) => (n == null ? "n/a" : `${n.toFixed(2)}%`);

/** 1 -> "1 fund", 3 -> "3 funds" */
export const countFunds = (n: number) => `${n} ${n === 1 ? "fund" : "funds"}`;

/** For chart axes: 1200000 is "₹12L". */
export const formatShortRupees = (n: number) => `₹${shortNumber.format(n)}`;

/** Where the prices of some holdings come from: "30 Dec 2026", or the file when its date is unknown. */
export function priceSource(holdings: { priceDate: string; fromFile: boolean }[]): string {
  const oldest = (list: typeof holdings) => list.map((h) => h.priceDate).sort()[0];
  const fromFile = holdings.filter((h) => h.fromFile);
  const published = holdings.filter((h) => !h.fromFile);
  const file = `your file of ${formatDate(oldest(fromFile) ?? holdings[0].priceDate)}`;
  if (published.length === 0) return file;
  return formatDate(oldest(published)) + (fromFile.length > 0 ? ` and ${file}` : "");
}

/** "Equity Scheme - Flexi Cap Fund" -> "Flexi Cap Fund" */
export const shortCategory = (category: string) => category.replace(/^[^-]*scheme[^-]*-\s*/i, "");

/** "Tata ELSS - Tax Saver Fund - Direct Plan" -> "Tata ELSS", for tight places. */
export const shortFundName = (name: string) =>
  name
    .replace(/\s*-?\s*\b(direct|regular)\b.*$/i, "")
    .replace(/\s*-?\s*tax saver/i, "")
    .replace(/\s+fund$/i, "")
    .trim() || name;

const month = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
/** "2026-11-30" -> "November 2026" */
export const formatMonth = (isoDate: string) => month.format(new Date(isoDate));
