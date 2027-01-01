import ExcelJS from "exceljs";
import Papa from "papaparse";
import { parseNumber } from "./numbers";

export type Sheet = { headers: string[]; rows: string[][] };

/** A problem with the uploaded file. Its message is written for the user and shown as it is. */
export class ImportError extends Error {
  override name = "ImportError";
}

export async function readSheet(name: string, bytes: Uint8Array): Promise<Sheet> {
  const extension = name.split(".").pop()?.toLowerCase();
  if (extension !== "csv" && extension !== "xlsx") {
    throw new ImportError("Upload a CSV or XLSX file.");
  }

  const grids = extension === "csv" ? [readCsv(bytes)] : await readHoldingsBook(bytes);
  for (const grid of grids) {
    const sheet = findTable(grid);
    if (sheet) return sheet;
  }
  throw new ImportError("No holdings table found in this file.");
}

function readCsv(bytes: Uint8Array): string[][] {
  const text = new TextDecoder().decode(bytes); // also removes a leading byte order mark
  return trimCells(Papa.parse<string[]>(text).data);
}

async function readHoldingsBook(bytes: Uint8Array): Promise<string[][][]> {
  const sheets = await readXlsx(bytes, "This file could not be read. Download it again from Zerodha and retry.");
  // Zerodha can put shares and mutual funds on separate sheets, so try mutual funds first.
  const isMutual = (sheet: { name: string }) => Number(/mutual/i.test(sheet.name));
  return sheets.sort((a, b) => isMutual(b) - isMutual(a)).map((sheet) => sheet.grid);
}

/** Every sheet of an Excel file as rows of text. */
export async function readXlsx(bytes: Uint8Array, unreadable: string): Promise<{ name: string; grid: string[][] }[]> {
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(bytes.slice().buffer);
  } catch {
    throw new ImportError(unreadable);
  }
  return book.worksheets.map((sheet) => {
    const grid: string[][] = [];
    // Visits only cells that exist. Some files are formatted down to row 1,048,576 with nothing there.
    sheet.eachRow((row) => {
      const cells: string[] = [];
      row.eachCell((cell, column) => {
        cells[column - 1] = cellText(cell.value);
      });
      grid.push(Array.from(cells, (cell) => cell ?? "")); // fills the gaps
    });
    return { name: sheet.name, grid: trimCells(grid) };
  });
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "object") return String(value);
  if ("result" in value) return cellText(value.result as ExcelJS.CellValue); // a formula
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("text" in value) return String(value.text); // a link
  return "";
}

const trimCells = (grid: string[][]) => grid.map((row) => row.map((cell) => cell.trim()));
const isNumeric = (cell: string) => parseNumber(cell) !== null;

const isBlank = (cell: string) => /^[-–—]*$/.test(cell); // files often write a dash for "nothing"

/**
 * Finds the header by its shape: at least 4 filled cells, none of them numbers, with numbers below.
 * A title row such as "Client ID, AB1234, Name, ..." can have that shape too, so of all the rows
 * that fit, the one with the most number columns under it wins. Everything above it is dropped.
 */
function findTable(grid: string[][]): Sheet | null {
  let best = { header: -1, data: -1, score: 1 };
  grid.forEach((row, header) => {
    const filled = row.flatMap((cell, i) => (isBlank(cell) ? [] : [i]));
    if (filled.length < 4 || filled.some((i) => isNumeric(row[i]))) return;

    const data = grid.findIndex((cells, i) => i > header && cells.filter(isNumeric).length >= 2);
    if (data === -1) return;
    const score = filled.filter((i) => isNumeric(grid[data][i] ?? "")).length;
    // When two rows tie above the same numbers, the closer one is the header.
    if (score > best.score || (score === best.score && data === best.data)) best = { header, data, score };
  });
  if (best.header === -1) return null;

  const columns = grid[best.header].flatMap((header, i) => (header ? [i] : []));
  const pick = (row: string[]) => columns.map((i) => row[i] ?? "");
  return {
    headers: pick(grid[best.header]),
    rows: grid
      .slice(best.header + 1)
      .map(pick)
      .filter((row) => row.some(Boolean)),
  };
}
