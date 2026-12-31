import { get, type SourceOptions } from "./http";

/** One plan of a mutual fund. A fund usually has several: Direct or Regular, Growth or IDCW. */
export type Scheme = {
  schemeCode: string;
  isin: string;
  name: string;
  plan: "direct" | "regular" | "other";
  option: string;
  isGrowth: boolean;
  /** Pays out dividends (IDCW). When this and isGrowth are both false, AMFI does not say. */
  paysOut: boolean;
  category: string;
  fundHouse: string;
  nav: number;
  /** YYYY-MM-DD */
  navDate: string;
};

const PAYS_OUT = /idcw|dividend|payout|reinvest/i;
const NAV_ALL_URL = "https://portal.amfiindia.com/spages/NAVAll.txt";

/** Downloads AMFI's public list of every mutual fund plan in India with its latest price. */
export async function fetchSchemes(options?: SourceOptions): Promise<Scheme[]> {
  const read = async (response: Response) => {
    const schemes = parseNavAll(await response.text());
    // The real list has about 14,000 plans. Far fewer means an error page or a cut-off download.
    if (schemes.length < 1000) throw new Error(`AMFI sent only ${schemes.length} funds`);
    return schemes;
  };
  const schemes = await get(NAV_ALL_URL, read, { ...options, site: "AMFI", tries: 2, timeoutMs: 30_000 });
  if (!schemes) throw new Error("AMFI's fund list has moved");
  return schemes;
}

/**
 * The file mixes three kinds of lines:
 *   Open Ended Schemes(Equity Scheme - Flexi Cap Fund)     a category
 *   PPFAS Mutual Fund                                      a fund house
 *   122639;INF879O01027;-;Parag Parikh ...;95.6164;29-Dec-2026     a plan, under the last two
 */
export function parseNavAll(text: string): Scheme[] {
  const schemes: Scheme[] = [];
  let category = "";
  let fundHouse = "";

  for (const line of text.split(/\r?\n/).map((l) => l.trim())) {
    const fields = line.split(";").map((field) => field.trim());

    if (fields.length === 1) {
      const heading = /Schemes?\s*\((.+)\)$/i.exec(line);
      if (heading) category = heading[1].trim();
      else if (line) fundHouse = line;
      continue;
    }

    const [schemeCode, growthIsin, reinvestIsin, name, plan, option, price, date] = fields;
    const nav = Number(price);
    const navDate = toIsoDate(date);
    const isin = [growthIsin, reinvestIsin].find((id) => /^INF\w{9}$/.test(id));
    if (!/^\d+$/.test(schemeCode) || !isin || !navDate || !(nav > 0)) continue;

    schemes.push({
      schemeCode,
      isin,
      name,
      plan: /direct/i.test(plan) ? "direct" : /regular/i.test(plan) ? "regular" : "other",
      option,
      isGrowth: /growth|cumulative/i.test(option) && !PAYS_OUT.test(option),
      paysOut: PAYS_OUT.test(option),
      category,
      fundHouse,
      nav,
      navDate,
    });
  }
  return schemes;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toIsoDate(text = ""): string | null {
  const parts = /^(\d{2})-(\w{3})-(\d{4})$/.exec(text);
  const month = parts ? MONTHS.indexOf(parts[2]) + 1 : 0;
  return parts && month ? `${parts[3]}-${String(month).padStart(2, "0")}-${parts[1]}` : null;
}
