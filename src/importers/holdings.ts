import type { ColumnMapping } from "./mapColumns";
import { parseNumber } from "./numbers";
import { ImportError, type Sheet } from "./readSheet";

export type Holding = {
  fundName: string;
  isin: string | null;
  quantity: number;
  averageCost: number;
  lastPrice: number;
  investedValue: number;
  currentValue: number;
};

/** Reads the real numbers, using the column names Gemini picked, and checks that they add up. */
export function toHoldings(sheet: Sheet, mapping: ColumnMapping): Holding[] {
  if (sheet.rows.length === 0) throw new ImportError("This file has no funds in it.");

  return sheet.rows.map((row, i) => {
    const text = (column: string) => row[sheet.headers.indexOf(column)] ?? "";
    const fundName = text(mapping.fundName);
    if (!fundName) throw new ImportError(`Row ${i + 1} of the table has no fund name.`);

    const number = (column: string) => {
      const value = parseNumber(text(column));
      if (value === null) throw new ImportError(`${fundName} has no valid number under "${column}".`);
      return value;
    };

    const quantity = number(mapping.quantity);
    const averageCost = number(mapping.averageCost);
    const lastPrice = number(mapping.lastPrice);
    const currentValue = number(mapping.currentValue);
    const investedValue = mapping.investedValue
      ? number(mapping.investedValue)
      : Math.round(quantity * averageCost * 100) / 100;

    // Nobody holds negative units or pays a negative price, so this means a wrong column.
    const negative = Math.min(quantity, averageCost, lastPrice) < 0;
    if (negative || !addsUp(quantity, lastPrice, currentValue) || !addsUp(quantity, averageCost, investedValue)) {
      throw new ImportError(`The numbers for ${fundName} do not add up, so nothing was imported.`);
    }

    const isin = mapping.isin ? text(mapping.isin) : "";
    return {
      fundName,
      isin: /^IN[A-Z0-9]{10}$/.test(isin) ? isin : null,
      quantity,
      averageCost,
      lastPrice,
      investedValue,
      currentValue,
    };
  });
}

/**
 * Checks that units x price equals the total, allowing for rounding.
 *
 * Prices are shown to 2 decimals, so each can be off by up to half a paisa (0.005), and that error
 * is multiplied by the units. We allow 1 rupee more for the total's own rounding.
 *
 * Example: 1,500.5 units bought at a true cost of 33.3840 come to 50,092.69. Zerodha shows the cost
 * as 33.38, and 1,500.5 x 33.38 = 50,086.69, which is 6.00 short. The allowance is
 * 1,500.5 x 0.005 + 1 = 8.50, so this passes. A mixed-up column would be off by far more.
 */
function addsUp(quantity: number, price: number, total: number): boolean {
  return Math.abs(quantity * price - total) <= Math.abs(quantity) * 0.005 + 1;
}
