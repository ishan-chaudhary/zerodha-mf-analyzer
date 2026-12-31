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

const CASH = (weight: number) => ["Cash", "", "", "", "", String(weight)];
const TITLE = (name: string) => [[name], ["Portfolio as on 30-11-26"], HEAD];

test.each([
  ["Alpha Hybrid Fund", "Alpha Hybrid Fund of Fund"],
  ["Alpha Hybrid Fund", "Alpha Hybrid Passive FOF"],
  ["Alpha Value ETF", "Alpha Value ETF FOF"],
  ["Alpha Term Fund - Series V", "Alpha Term Fund - Series VI"],
  ["Alpha Flexi Cap Fund", "New Alpha Flexi Cap Fund"],
])("%s is not %s", (wanted, inFile) => {
  expect(findStockList([[...TITLE(inFile), stock("Bank One", A, 95), CASH(5)]], wanted)).toBeNull();
});

test.each([
  "SCHEME NAME : Alpha Flexi Cap Fund", "Scheme: Alpha Flexi Cap Fund.", "Alpha Flexi Cap Fund (Erstwhile Alpha Fund of Fund)",
  "Alpha Flexi Cap Fund - An open ended scheme", "Portfolio Statement of Alpha Flexi Cap Fund as on 30 Nov 2026",
  "MONTHLY PORTFOLIO STATEMENT OF ALPHA FLEXI CAP FUND FOR NOVEMBER 2026", "Alpha Flexi Cap Fund (An open-ended dynamic equity scheme investing across large cap stocks)",
])("recognises the title %s", (title) => {
  expect(findStockList([[...TITLE(title), stock("Bank One", A, 95), CASH(5)]], "Alpha Flexi Cap Fund")).not.toBeNull();
});

test("rejects a file whose ISINs can't be read, and reads lowercase ones", () => {
  const list = (isin: string) => findStockList([[...TITLE("Alpha Flexi Cap Fund"), stock("Bank One", isin, 95), CASH(5)]], "Alpha Flexi Cap Fund");
  expect(() => list("")).toThrow("ISIN");
  expect(list(A.toLowerCase())?.stocks).toEqual([{ isin: A, name: "Bank One", weight: 95 }]);
});

test("never uses the next fund's table when the fund's own one is wrong", () => {
  const grid = [
    ...TITLE("Alpha Mid Cap Fund"), stock("Bank One", A, 60), ["TOTAL : Alpha Mid Cap Fund"],
    ...TITLE("Alpha Gilt Fund"), stock("Bank Two", B, 95), CASH(5),
  ];
  expect(() => findStockList([grid], "Alpha Mid Cap Fund")).toThrow("add up to 60%");
});

test("sold futures don't count towards 100%, but reduce the stock", () => {
  const grid = [
    ...TITLE("Alpha Arbitrage Fund"), stock("Bank One", A, 60), stock("Bank Two", B, 30), stock("Bank One^", A, -55), CASH(10),
  ];
  expect(findStockList([grid], "Alpha Arbitrage Fund")?.stocks).toEqual([
    { isin: B, name: "Bank Two", weight: 30 }, { isin: A, name: "Bank One", weight: 5 },
  ]);
});

test("bought futures in a derivatives section don't count towards 100% either", () => {
  const grid = [
    ...TITLE("Alpha Savings Fund"), ["EQUITY"], stock("Bank One", A, 60), ["Sub Total", "", "", "", "", "60"],
    ["DERIVATIVES"], ["(a) Index / Stock Futures"], stock("Bank Two", B, 8), stock("Bank One", A, -20), ["Sub Total", "", "", "", "", "-12"],
    ["DEBT INSTRUMENTS"], stock("A bond", BOND, 40),
  ];
  expect(findStockList([grid], "Alpha Savings Fund")?.stocks).toEqual([
    { isin: A, name: "Bank One", weight: 40 }, { isin: B, name: "Bank Two", weight: 8 },
  ]);
});

test("subtracts futures listed by name in their own table under the grand total", () => {
  const grid = [
    ...TITLE("Alpha Arbitrage Fund"), stock("Bank One Ltd.", A, 60), stock("Bank Two Ltd.", B, 30), CASH(10),
    ["GRAND TOTAL (AUM)", "", "", "", "", "100"], ["DERIVATIVES"],
    ["Name of the Instrument", "Long / Short", "Industry", "Quantity", "Market value", "% to AUM"], ["Stock Futures"],
    ["Bank One Ltd. 29.12.2026", "Short", "Banks", "-5", "-5", "-59.5"], ["Derivatives Total", "", "", "", "-5", "-59.5"],
    ["Bank Two Ltd. 29.12.2026", "Short", "Banks", "-5", "-5", "-10"],
  ];
  expect(findStockList([grid], "Alpha Arbitrage Fund")?.stocks).toEqual([
    { isin: B, name: "Bank Two Ltd.", weight: 30 }, { isin: A, name: "Bank One Ltd.", weight: 0.5 },
  ]);
});

test("a made-up code for silver is not a foreign share", () => {
  const grid = [...TITLE("Alpha Multi Asset Fund"), stock("Bank One", A, 60), stock("Silver", "IDIA00500002", 40)];
  expect(findStockList([grid], "Alpha Multi Asset Fund")?.stocks).toHaveLength(1);
});
