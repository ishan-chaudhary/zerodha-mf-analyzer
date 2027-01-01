import { unzipSync } from "fflate";
import { parseNumber } from "./numbers";
import { ImportError, readXlsx } from "./readSheet";

/** `weight` is the share of the fund's money in this stock, in percent. */
export type Stock = { isin: string; name: string; weight: number };

/** The shares a fund held on one day, largest first. Bonds, gold and cash are left out. */
export type StockList = {
  /** YYYY-MM-DD */
  asOf: string;
  stocks: Stock[];
};

const UNREADABLE = "This file could not be read. Download it again from the fund house and retry.";
const MAX_UNZIPPED_BYTES = 40 * 1024 * 1024;

/** Every sheet of a fund house's file as rows of text. A zip is opened, and its Excel files are read. */
export async function readBook(name: string, bytes: Uint8Array): Promise<string[][][]> {
  const extension = name.split(".").pop()?.toLowerCase();
  if (extension === "xls") {
    throw new ImportError("This is an old Excel file (.xls). Open it, save it as .xlsx, then upload that.");
  }
  if (extension !== "xlsx" && extension !== "zip") throw new ImportError("Upload an XLSX or ZIP file.");

  const files = extension === "zip" ? unzip(bytes) : [bytes];
  const books = await Promise.all(files.map((file) => readXlsx(file, UNREADABLE)));
  return books.flat().map(({ grid }) => grid.map((row) => row.map((cell) => cell.replace(/\s+/g, " "))));
}

function unzip(bytes: Uint8Array): Uint8Array[] {
  try {
    const files = unzipSync(bytes, {
      filter: (file) => /\.xlsx$/i.test(file.name) && file.originalSize <= MAX_UNZIPPED_BYTES,
    });
    return Object.values(files);
  } catch {
    throw new ImportError(UNREADABLE);
  }
}

/** `future` marks a bet on a stock's price. It comes on top of the 100% the fund holds. */
type Row = { name: string; isin: string; weight: number; future: boolean };
type Table = { title: string[][]; asOf: string | null; rows: Row[] };

/**
 * Finds one fund's stock list in a file, which may hold every fund of the fund house. Returns null
 * when the fund isn't in it. Throws when it is, but the figures can't be trusted.
 */
export function findStockList(grids: string[][][], fundName: string): StockList | null {
  // Notes under a table can look like another table, but have no rows.
  const tables = grids.flatMap(findTables).filter((table) => table.rows.length > 0);
  const wanted = titleName(fundName);
  const titled = (same: (title: string) => boolean) =>
    tables.find(({ title }) => title.some((row) => row.some((cell) => same(titleName(cell)))));
  const withoutFund = (name: string) => name.replace(/fund$/, ""); // some files leave out "Fund"
  const table = titled((title) => title === wanted) ?? titled((title) => withoutFund(title) === withoutFund(wanted));
  if (!table) return null;

  const { asOf, rows } = table;
  const reject = (problem: string) =>
    new ImportError(`${problem}, so this file was not used. Its layout may have changed.`);
  const held = add(rows.filter((row) => !row.future));
  const scale = held < 1.5 ? 100 : 1; // some files write 100% as 1
  const { ok, total } = addsTo100(rows, scale);
  if (!ok) {
    throw reject(`The weights of ${fundName} add up to ${Math.round(total)}%, not 100%`);
  }
  if (!asOf) throw reject(`The list of ${fundName} has no date`);
  if (add(rows.filter((row) => row.isin && !row.future)) < held / 2) {
    throw reject(`Most of the list of ${fundName} has no readable ISIN`);
  }
  return { asOf, stocks: shares(rows, scale) };
}

const add = (rows: Row[]) => rows.reduce((total, row) => total + row.weight, 0);

/**
 * Everything a fund holds, cash included, makes up 100% of it. Futures come on top, but some funds
 * balance them with a cash line, so either total may be right.
 */
export function addsTo100(rows: Row[], scale = 1): { ok: boolean; total: number } {
  const total = add(rows.filter((row) => !row.future)) * scale;
  return { ok: [total, add(rows) * scale].some((sum) => sum >= 98 && sum <= 102), total };
}

/** "SCHEME NAME : Alpha Fund (Erstwhile Beta Fund)" -> "alphafund", to compare names in full. */
export const titleName = (text: string) =>
  plain(
    text
      .replace(/\(.*$/, "")
      .replace(/^(scheme( name)?|fund name|(monthly )?portfolio( statement)? (of|for))\b[\s:-]+/i, "")
      .replace(/\b(an? open\b|as (on|of|at)\b|for (the month|[a-z]+ \d{4})).*$/i, ""),
  );

/** Adds up the rows of each stock. A future the fund has sold counts against the shares it holds. */
export function shares(rows: Row[], scale = 1): Stock[] {
  const byIsin = new Map<string, Stock>();
  for (const row of rows) {
    if (!isShare(row)) continue;
    const { isin, name, weight } = row;
    const seen = byIsin.get(isin) ?? { isin, name, weight: 0 };
    byIsin.set(isin, { ...seen, weight: seen.weight + weight * scale });
  }
  return [...byIsin.values()]
    .map((stock) => ({ ...stock, weight: Math.round(stock.weight * 10_000) / 10_000 }))
    .filter((stock) => stock.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

/**
 * Whether an ISIN is a company's shares. In Indian ones, INE or IN9 is a company, the next four
 * characters say which, and the two after that say what it issued: 01 is shares, 08 a bond, and so on.
 * Foreign ones don't say, but Indian equity funds hold foreign shares, not foreign bonds. Some fund
 * houses also make up a foreign-looking code for silver.
 */
const isShare = ({ isin, name }: Row) =>
  isin.startsWith("IN") ? /^IN[E9]\w{4}01/.test(isin) : isin !== "" && !/^(gold|silver)\b/i.test(name);

const TITLE_ROWS = 15;

/**
 * Splits a sheet into tables. A header has an ISIN column and a "% of net assets" column. It starts
 * a new table when the lines above it give a date. Otherwise it repeats the header of the same one.
 */
function findTables(grid: string[][]): Table[] {
  const tables: Table[] = [];
  let columns = { isin: -1, name: -1, weight: -1 };
  let current: Table | null = null;
  let previousEnd = 0; // the row after the last one that belonged to a table
  let inFutures = false; // under a heading such as "Stock Futures"
  let extra: { table: Table; name: number; weight: number } | null = null; // futures under the grand total

  grid.forEach((row, i) => {
    const header = headerColumns(row);
    if (header) {
      const title = grid.slice(Math.max(previousEnd, i - TITLE_ROWS), i);
      const asOf = findDate(title);
      previousEnd = i + 1;
      extra = null;
      if (asOf || tables.length === 0) {
        tables.push((current = { title, asOf, rows: [] }));
        inFutures = false;
      }
      columns = header;
      return;
    }
    if (!current) {
      extra = futuresHeader(row, tables.at(-1)) ?? extra;
      if (extra && addFuture(row, extra) === "end") extra = null;
      return;
    }

    const isin = /^[A-Z]{2}[A-Z0-9]{9}\d$/.exec((row[columns.isin] ?? "").toUpperCase())?.[0] ?? "";
    const name = row[columns.name] ?? "";
    if (!isin && /^(grand total|net assets)/i.test(name)) {
      current = null; // only futures and notes follow, until the next table
      previousEnd = i + 1;
      return;
    }
    const weight = parseNumber((row[columns.weight] ?? "").replace("%", ""));
    if (weight === null) {
      // A heading, or a stock under 0.01%, which files mark with a symbol.
      if (/^total\b/i.test(row.find(Boolean) ?? "")) previousEnd = i + 1;
      else if (!isin && name && !/\btotal\b/i.test(name))
        inFutures = /derivative|future|option/i.test(name) && !/margin/i.test(name);
      return;
    }
    previousEnd = i + 1;
    if (!isin && /\btotal\b/i.test(name)) return; // already counted, row by row
    // A fund can't hold less than none of a stock, so below zero is a future it has sold.
    const future = inFutures || (weight < 0 && (isin !== "" || /\bcommodity\b/i.test(name)));
    current.rows.push({ isin, name: name.replace(/^EQ - /, ""), weight, future });
  });
  return tables;
}

/** Some files list futures under the grand total, in a table with a "Long / Short" column and no ISINs. */
function futuresHeader(row: string[], table: Table | undefined) {
  const weight = row.findIndex(isWeightHeader);
  const name = row.findIndex(isNameHeader);
  return table && weight !== -1 && name !== -1 && row.some((cell) => /long\s*\/\s*short/i.test(cell))
    ? { table, name, weight }
    : null;
}

/** Adds a future to the stock of the same name: "Bank One Ltd. 29.12.2026" goes with "Bank One Ltd.". */
function addFuture(
  row: string[],
  { table, name, weight }: { table: Table; name: number; weight: number },
): "end" | undefined {
  if (/\btotal$/i.test(row[name] ?? "")) return "end";
  const stockName = plain((row[name] ?? "").replace(/\s*\d{1,2}[./-]\d{1,2}[./-]\d{4}$/, ""));
  const stock = table.rows.find((held) => held.isin && plain(held.name) === stockName);
  const amount = parseNumber((row[weight] ?? "").replace("%", ""));
  if (stock && amount !== null) table.rows.push({ ...stock, weight: amount, future: true });
}

const isWeightHeader = (cell: string) => cell.includes("%") && /\b(nav|net assets?|aum)\b/i.test(cell);
const isNameHeader = (cell: string) => /\b(name|instrument|issuer|security|company)\b/i.test(cell);

function headerColumns(row: string[]) {
  const isin = row.findIndex((cell) => /^isin\b/i.test(cell));
  const weight = row.findIndex(isWeightHeader);
  if (isin === -1 || weight === -1) return null;
  const name = row.findIndex(isNameHeader);
  return { isin, weight, name };
}

/** Letters and digits only, to compare names that differ in capitals and punctuation. */
export const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");

/** The date a title gives, as YYYY-MM-DD. "As on 30 Nov 2026" wins over any other line with a date. */
function findDate(title: string[][]): string | null {
  const lines = title.map((row) => [...new Set(row)].join(" "));
  const asOn = lines.flatMap((line) => /\bas (?:on|of|at)\b(.*)/i.exec(line)?.[1] ?? []);
  const others = lines.filter((line) => /\b(portfolio|statement)\b/i.test(line));
  for (const text of [...asOn, ...others]) {
    const date = readDate(text);
    if (date) return date;
  }
  return null;
}

const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function readDate(text: string): string | null {
  const find = (pattern: string) => new RegExp(pattern, "i").exec(text);
  const monthNumber = (name: string) => MONTHS.indexOf(name.toLowerCase()) + 1;

  let m = find("(\\d{4})-(\\d{2})-(\\d{2})"); // 2026-11-30
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = find(`(\\d{1,2})(?:st|nd|rd|th)?[\\s,-]+${MONTH}[\\s,-]+(\\d{4})`); // 30th November, 2026
  if (m) return isoDate(+m[3], monthNumber(m[2]), +m[1]);
  m = find(`${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+(\\d{4})`); // November 30, 2026
  if (m) return isoDate(+m[3], monthNumber(m[1]), +m[2]);
  m = find("(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4}|\\d{2})\\b"); // 30/11/2026 or 30-11-26, day first
  if (m) return isoDate((+m[3] % 100) + 2000, +m[2], +m[1]);
  m = find(`\\b${MONTH}[\\s,-]+(\\d{4})`); // November 2026, which means its last day
  return m ? isoDate(+m[2], monthNumber(m[1]) + 1, 0) : null;
}

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const isReal = day === 0 || (date.getUTCMonth() === month - 1 && date.getUTCDate() === day);
  return isReal ? date.toISOString().slice(0, 10) : null;
}
