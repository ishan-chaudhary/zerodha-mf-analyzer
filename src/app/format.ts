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

/** For chart axes: 1200000 is "₹12L". */
export const formatShortRupees = (n: number) => `₹${shortNumber.format(n)}`;

/** "Equity Scheme - Flexi Cap Fund" -> "Flexi Cap Fund" */
export const shortCategory = (category: string) => category.replace(/^[^-]*scheme[^-]*-\s*/i, "");
