import { readXlsx } from "@/importers/readSheet";
import { parseNumber } from "@/importers/numbers";
import { plain } from "@/importers/stockLists";
import { get, type SourceOptions } from "./http";

/** Prices by AMFI scheme code, on one day. */
export type PastPrices = { date: string; navs: Map<string, number> };

/** Yearly cost in percent, by fund name as `plain` writes it. */
export type Costs = Map<string, { cost: number; date: string }>;

const PRICES_URL = "https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx";
const COSTS_URL = "https://www.amfiindia.com/api/populate-te-rdata-revised";
const ENOUGH_FUNDS = 3000; // a working day has about 8,000, a weekend or holiday a few hundred
const DAY_MS = 24 * 60 * 60 * 1000;

/** The price of every fund in India on a day, or on the last working day before it. */
export async function fetchPastPrices(isoDate: string, options?: SourceOptions): Promise<PastPrices> {
  for (let back = 0; back < 7; back++) {
    const date = new Date(Date.parse(isoDate) - back * DAY_MS).toISOString().slice(0, 10);
    const day = amfiDate(date);
    const text = await get(`${PRICES_URL}?frmdt=${day}&todt=${day}`, (response) => response.text(), {
      ...options,
      site: "AMFI",
      tries: 2,
      timeoutMs: 45_000,
    });
    const navs = readPrices(text ?? "");
    if (navs.size >= ENOUGH_FUNDS) return { date, navs };
  }
  throw new Error(`AMFI has no prices for the week up to ${isoDate}`);
}

/** Lines look like 122639;Parag Parikh Flexi Cap Fund;Direct Plan;Growth;INF879O01027;;95.61;30-Dec-2025 */
function readPrices(text: string): Map<string, number> {
  const navs = new Map<string, number>();
  for (const line of text.split(/\r?\n/)) {
    const fields = line.split(";");
    const nav = Number(fields[6]);
    if (/^\d+$/.test(fields[0]) && nav > 0) navs.set(fields[0], nav);
  }
  return navs;
}

const amfiDate = (isoDate: string) =>
  new Date(isoDate)
    .toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .replaceAll(" ", "-");

/** AMFI's official yearly cost of every fund's direct plan. The file has a row per fund per day. */
export async function fetchCosts(month: string, options?: SourceOptions): Promise<Costs> {
  const [year, monthNumber] = month.split("-");
  const url = `${COSTS_URL}?MF_ID=All&Month=${monthNumber}-${year}&strCat=-1&strType=1&excel=true`;
  const read = async (response: Response) => new Uint8Array(await response.arrayBuffer());
  const bytes = await get(url, read, { ...options, site: "AMFI", tries: 2, timeoutMs: 90_000 }); // 4 MB, and slow
  if (!bytes) throw new Error("AMFI's cost file has moved");

  const [{ grid }] = await readXlsx(bytes, "AMFI's cost file could not be read");
  const headers = grid.find((row) => row.includes("Scheme Name")) ?? [];
  const column = (name: string) => headers.findIndex((header) => header.startsWith(name));
  const [name, date, cost] = [column("Scheme Name"), column("TER Date"), column("Direct Plan - Total TER")];
  if (name < 0 || date < 0 || cost < 0) throw new Error("AMFI's cost file has a new layout");

  const costs: Costs = new Map();
  for (const row of grid) {
    const value = parseNumber(row[cost] ?? "");
    const day = /^\d{4}-\d{2}-\d{2}/.exec(row[date] ?? "")?.[0];
    if (!value || value < 0 || !day) continue;
    const key = plain(row[name]);
    if (day >= (costs.get(key)?.date ?? "")) costs.set(key, { cost: value, date: day });
  }
  if (costs.size < 1000) throw new Error(`AMFI's cost file has only ${costs.size} funds`);
  return costs;
}
