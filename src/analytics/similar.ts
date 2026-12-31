import type { Scheme } from "@/sources/amfi";

export type FundType = "equity" | "hybrid" | "debt" | "gold" | "index";

/** Funds with the same key do the same job, so their results can be compared. */
export type Group = { key: string; type: FundType; label: string };

/**
 * Which funds a fund can fairly be compared with. Null when AMFI's category is too mixed to say:
 * a defence fund and a banking fund are both "thematic", but one beating the other means nothing.
 */
export function groupOf({ category, name }: Pick<Scheme, "category" | "name">): Group | null {
  // Open-ended categories read "Equity Scheme - Small Cap Fund". Closed ones are a single word.
  const [, family, kind] = /^(.+?) - (.+)$/.exec(category) ?? [];
  if (!family || /exchange traded|etf/i.test(`${family} ${kind}`)) return null;

  if (/index funds/i.test(category)) {
    // Index funds only copy an index, so the ones to compare are those that copy the same one.
    const index = /\b(nifty|bse|s&p|crisil|nasdaq|msci)\b.*?(?=\s*\bindex\b|\s*\bfund\b|$)/i.exec(name)?.[0];
    return index ? group("index", index.toLowerCase(), `${index} index funds`) : null;
  }
  if (/fofs?\b|fund of funds/i.test(category)) {
    const onlyGold = /\bgold\b/i.test(name) && !/silver|mining|overseas/i.test(`${name} ${family}`);
    return onlyGold ? group("gold", "gold", "gold funds") : null;
  }

  // AMFI is renaming its categories, and both spellings are in use at the same time.
  const short = kind
    .toLowerCase()
    .replace(/[-\s]*tax saver/, "")
    .replace(/\b(debt|funds?)\b/g, "")
    .replace(/\bduration\b/g, "term")
    .replace(/\s+/g, " ")
    .trim();
  if (/sectoral|thematic|fixed term|other/.test(short)) return null;
  if (/debt|income/i.test(family)) return group("debt", short, `${short} debt funds`);
  if (/hybrid/i.test(family)) return group("hybrid", short, `${short} funds`);
  if (/equity/i.test(family)) return group("equity", short, short === "elss" ? "ELSS funds" : `${short} funds`);
  return null;
}

const group = (type: FundType, kind: string, label: string): Group => ({
  key: `${type}:${kind.replace(/[^a-z0-9]/g, "")}`,
  type,
  label,
});

const NIFTY_50 = "120716"; // UTI Nifty 50 Index Fund
const NIFTY_MIDCAP_150 = "147622"; // Motilal Oswal, like the next two: the oldest ones with a Direct plan
const NIFTY_SMALLCAP_250 = "147623";
const NIFTY_500 = "147625";

/**
 * The index fund a share fund should beat, as an AMFI scheme code: if it doesn't, you could have
 * bought the whole market of its size at a low cost. Index, debt and gold funds have none.
 */
export function benchmarkFor({ type, key }: Group): string | null {
  if (type !== "equity") return null;
  if (key === "equity:largecap") return NIFTY_50;
  if (key === "equity:midcap") return NIFTY_MIDCAP_150;
  if (key === "equity:smallcap") return NIFTY_SMALLCAP_250;
  return NIFTY_500;
}

/**
 * The middle value once sorted. Half of the funds did better and half did worse.
 *
 * Example: of 9, 1 and 4 it is 4. With an even count it is halfway between the middle two, so of
 * 1, 2, 4 and 100 it is 3. The average would be 26.75, pulled up by one odd fund.
 */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(value * 100) / 100;
}
