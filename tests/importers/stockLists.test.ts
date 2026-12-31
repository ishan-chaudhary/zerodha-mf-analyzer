import ExcelJS from "exceljs";
import { zipSync } from "fflate";
import { findStockList, readBook } from "@/importers/stockLists";

// Invented funds and weights, in the layouts the fund houses really use.
const A = "INE040A01034";
const B = "INE090A01021";
const C = "INE002A01018";
const US = "US02079K3059";
const BOND = "INE403D08207";

const HEAD = ["Name of the Instrument", "ISIN", "Industry", "Quantity", "Market value", "% to Net Assets"];
const stock = (name: string, isin: string, weight: number | string) => [name, isin, "Banks", "10", "100", String(weight)];
const plain = (weights = [0.5, 0.3, 0.2]) => [
  ["Alpha Flexi Cap Fund (An open-ended scheme)"],
  ["Monthly Portfolio Statement as on November 30, 2026"],
  HEAD,
  ["Equity & Equity related"],
  stock("Bank One", A, weights[0]),
  stock("Bank Two", B, weights[1]),
  ["Sub Total", "", "", "", "200", "0.8"],
  ["Net Receivables / (Payables)", "", "", "", "20", String(weights[2])],
  ["GRAND TOTAL", "", "", "", "220", "1"],
];

test("reads the stocks, their weights in percent and the date", () => {
  expect(findStockList([plain()], "Alpha Flexi Cap Fund")).toEqual({
    asOf: "2026-11-30",
    stocks: [{ isin: A, name: "Bank One", weight: 50 }, { isin: B, name: "Bank Two", weight: 30 }],
  });
});

test("weights already in percent stay as they are", () => {
  expect(findStockList([plain([50, 30, 20])], "Alpha Flexi Cap Fund")?.stocks[0].weight).toBe(50);
});

test("matches names whatever their capitals and punctuation, but not other funds", () => {
  expect(findStockList([plain()], "ALPHA FLEXI-CAP FUND")).not.toBeNull();
  expect(findStockList([plain()], "Alpha Mid Cap Fund")).toBeNull();
});

test("prefers the full name over a fund whose name only starts the same", () => {
  const etf = plain([0.1, 0.1, 0.8]);
  etf[0] = ["Alpha Flexi Cap ETF"];
  expect(findStockList([etf, plain()], "Alpha Flexi Cap Fund")?.stocks[0].weight).toBe(50);
});

test("keeps only shares, and nets futures against them", () => {
  const grid = [
    ["Alpha Flexi Cap Fund"], ["Portfolio as on 30-11-26"], HEAD,
    stock("EQ - BANK ONE LTD.", A, 60), stock("Bank Two", B, 20), stock("Alphabet Inc A", US, 5),
    stock("Bank One Futures", A, -10), stock("Bank Two Futures", B, -20),
    stock("A bond", BOND, 40), stock("Tiny Ltd", C, "$"), ["Cash", "", "", "", "", "5"],
  ];
  expect(findStockList([grid], "Alpha Flexi Cap Fund")?.stocks).toEqual([
    { isin: A, name: "BANK ONE LTD.", weight: 50 }, { isin: US, name: "Alphabet Inc A", weight: 5 },
  ]);
});

test("a stock with Total in its name is not a total", () => {
  const grid = plain();
  grid[4] = stock("Adani Total Gas Limited", A, 0.5);
  expect(findStockList([grid], "Alpha Flexi Cap Fund")?.stocks[0].name).toBe("Adani Total Gas Limited");
});

test("ignores tables after the grand total", () => {
  const grid = [...plain(), ["Notes"], ["Security", "ISIN Code", "", "", "", "(as % to NAV)"], stock("Bank One", A, 0.9)];
  expect(findStockList([grid], "Alpha Flexi Cap Fund")?.stocks[0].weight).toBe(50);
});

test("a repeated header inside one fund continues its table", () => {
  const grid = plain();
  grid.splice(5, 0, HEAD);
  expect(findStockList([grid], "Alpha Flexi Cap Fund")?.stocks).toHaveLength(2);
});

test("finds a fund among several in one sheet, with no grand totals", () => {
  const fund = (name: string, weight: number) => [
    ["SCHEME CODE784STARTS"], [`SCHEME: ${name}`], ["PORTFOLIO DISCLOSURE AS OF 30/11/2026 (in Lacs)"],
    HEAD, stock("EQ - BANK ONE", A, weight), ["NET CURRENT ASSETS", "", "", "", "", String(100 - weight)],
    [`TOTAL : ${name}`], ["* less than 0.01"],
  ];
  const sheet = [...fund("Alpha - Mid Cap Fund.", 90), ...fund("Alpha Nifty Index Fund", 70)];
  expect(findStockList([sheet], "Alpha Mid Cap Fund")?.stocks[0].weight).toBe(90);
  expect(findStockList([sheet], "Alpha Nifty Index Fund")?.stocks[0].weight).toBe(70);
});

test.each([
  ["Portfolio as on 30-11-26"], ["PORTFOLIO DISCLOSURE AS OF 30/11/2026"], ["PORTFOLIO STATEMENT AS ON 30 Nov 2026"],
  ["Portfolio as on 30th November, 2026"], ["PORTFOLIO STATEMENT FOR NOVEMBER 2026"], ["Statement as on November 30, 2026"],
])("reads the date in %s", (line) => {
  const grid = plain();
  grid[1] = [line];
  expect(findStockList([grid], "Alpha Flexi Cap Fund")?.asOf).toBe("2026-11-30");
});

test("reads a date in the cell beside its label", () => {
  const grid = plain();
  grid[1] = ["PORTFOLIO STATEMENT AS ON :", "2026-11-30T00:00:00.000Z"];
  expect(findStockList([grid], "Alpha Flexi Cap Fund")?.asOf).toBe("2026-11-30");
});

test("rejects weights that don't add up, and a missing date", () => {
  expect(() => findStockList([plain([0.5, 0.1, 0.1])], "Alpha Flexi Cap Fund")).toThrow("add up to 70%");
  const undated = plain();
  undated[1] = [""];
  expect(() => findStockList([undated], "Alpha Flexi Cap Fund")).toThrow("no date");
});

async function xlsx(rows: unknown[][]) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("One").addRows(rows);
  return new Uint8Array(await book.xlsx.writeBuffer());
}

test("reads an xlsx file, and xlsx files inside a zip", async () => {
  const bytes = await xlsx(plain());
  expect(findStockList(await readBook("a.xlsx", bytes), "Alpha Flexi Cap Fund")?.stocks).toHaveLength(2);
  const zip = zipSync({ "old.xls": new Uint8Array([1]), "folder/list.xlsx": bytes });
  expect(findStockList(await readBook("a.zip", zip), "Alpha Flexi Cap Fund")?.stocks).toHaveLength(2);
});

test("reads headers with line breaks inside them", async () => {
  const rows = plain();
  rows[2] = [...HEAD.slice(0, 5), "% to Net\n Assets"];
  expect(findStockList(await readBook("a.xlsx", await xlsx(rows)), "Alpha Flexi Cap Fund")?.stocks).toHaveLength(2);
});

test("skips over a million empty rows and thousands of empty columns quickly", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("One");
  sheet.addRows(plain());
  sheet.getCell("XFD1048576").value = "end";
  const bytes = new Uint8Array(await book.xlsx.writeBuffer());
  const start = Date.now();
  expect(findStockList(await readBook("a.xlsx", bytes), "Alpha Flexi Cap Fund")?.stocks).toHaveLength(2);
  expect(Date.now() - start).toBeLessThan(2000);
});

test("explains files it can't read", async () => {
  await expect(readBook("a.xls", new Uint8Array([1]))).rejects.toThrow("save it as .xlsx");
  await expect(readBook("a.pdf", new Uint8Array([1]))).rejects.toThrow("XLSX");
  await expect(readBook("a.xlsx", new Uint8Array([1]))).rejects.toThrow("could not be read");
  await expect(readBook("a.zip", new Uint8Array([1]))).rejects.toThrow("could not be read");
});
