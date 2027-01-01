/** What one source was worth on the day you checked. `invested` is null when you don't track it. */
export type Entry = { sourceId: string; worth: number; invested: number | null };

/**
 * Adds up sources. The gain counts only those with an invested amount.
 *
 * Example: funds worth 1,500 with 1,000 invested, and a pension worth 500 with no invested amount.
 * Together they are worth 2,000, and the gain is 1,500 - 1,000 = 500. The pension adds no gain,
 * because we can't tell how much of it is growth.
 */
export function addUp(entries: Entry[]) {
  const known = entries.filter((entry) => entry.invested !== null);
  const sum = (amounts: number[]) => round(amounts.reduce((total, amount) => total + amount, 0));
  const invested = known.length > 0 ? sum(known.map((entry) => entry.invested ?? 0)) : null;
  return {
    worth: sum(entries.map((entry) => entry.worth)),
    invested,
    gain: invested === null ? null : round(sum(known.map((entry) => entry.worth)) - invested),
  };
}

/**
 * Compares each check with the one before it. `checks` must be oldest first.
 *
 *   change % = (this total - last total) / last total x 100
 *
 * Example: from 1,000 to 1,100 is a change of 100, or 10%.
 *
 * This is not a return: money you added counts as change too, and so does a longer gap between checks.
 */
export function history(checks: { date: string; total: number }[]) {
  return checks.map(({ date, total }, i) => {
    const before = checks[i - 1]?.total;
    if (before === undefined) return { date, total, change: null, changePercent: null };
    const change = round(total - before);
    return { date, total, change, changePercent: before > 0 ? round((change / before) * 100) : null };
  });
}

const round = (n: number) => Math.round(n * 100) / 100;
