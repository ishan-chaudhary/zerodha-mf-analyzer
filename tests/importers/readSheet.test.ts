import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { readSheet } from "@/importers/readSheet";

const fixture = new Uint8Array(readFileSync("tests/fixtures/holdings.csv"));
const HEADER = ["Instrument", "Qty.", "Avg. cost", "LTP", "Invested", "Cur. val"];

async function xlsx(sheets: Record<string, unknown[][]>) {
  const book = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) book.addWorksheet(name).addRows(rows);
  return new Uint8Array(await book.xlsx.writeBuffer());
}

test("csv: drops the empty column and trailing blank rows", async () => {
  const sheet = await readSheet("holdings.csv", fixture);
  expect(sheet.headers).toEqual([
    "Instrument", "Qty.", "Avg. cost", "LTP", "Invested", "Cur. val", "P&L", "Net chg.", "Day chg.",
  ]);
  expect(sheet.rows).toHaveLength(3);
  expect(sheet.rows[0].slice(0, 2)).toEqual(["Parag Parikh Flexi Cap Fund", "100"]);
});

test("xlsx: skips title rows above the header", async () => {
  const bytes = await xlsx({
    Holdings: [["Client ID", "AB1234"], [], HEADER, ["Fund A", 10, 5, 6.5, 50, 65]],
  });
  const sheet = await readSheet("holdings.xlsx", bytes);
  expect(sheet).toEqual({ headers: HEADER, rows: [["Fund A", "10", "5", "6.5", "50", "65"]] });
});

test("xlsx: reads the result of a formula", async () => {
  const bytes = await xlsx({
    Holdings: [HEADER, ["Fund A", 10, 5, 6.5, 50, { formula: "B2*D2", result: 65 }]],
  });
  expect((await readSheet("h.xlsx", bytes)).rows[0][5]).toBe("65");
});

test('xlsx: prefers the sheet named "mutual"', async () => {
  const bytes = await xlsx({
    Equity: [HEADER, ["Share A", 1, 1, 1, 1, 1]],
    "Mutual Funds": [HEADER, ["Fund A", 10, 5, 6.5, 50, 65]],
  });
  expect((await readSheet("h.XLSX", bytes)).rows[0][0]).toBe("Fund A");
});

test("rejects other file types", async () => {
  await expect(readSheet("a.pdf", fixture)).rejects.toThrow("Upload a CSV or XLSX file.");
});

test("rejects files with no table", async () => {
  await expect(readSheet("a.csv", new Uint8Array())).rejects.toThrow("No holdings table found in this file.");
  await expect(readSheet("a.xlsx", fixture)).rejects.toThrow("This file could not be read.");
});

test("skips a wide title row that sits above a row of numbers", async () => {
  const csv = [
    "Client ID,AB1234,Name,Asha Rao",
    "Invested,5000,Current,9561",
    HEADER.join(","),
    "Fund A,10,5,6.5,50,65",
  ].join("\n");
  const sheet = await readSheet("h.csv", new TextEncoder().encode(csv));
  expect(sheet).toEqual({ headers: HEADER, rows: [["Fund A", "10", "5", "6.5", "50", "65"]] });
});

test("a fund with only dashes is not mistaken for the header", async () => {
  const csv = [HEADER.join(","), "Fund A,-,-,-,-,-", "Fund B,10,5,6.5,50,65"].join("\n");
  await expect(readSheet("h.csv", new TextEncoder().encode(csv))).resolves.toMatchObject({ headers: HEADER });
});
