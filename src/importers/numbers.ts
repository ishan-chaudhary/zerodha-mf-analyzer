/**
 * Reads a number the way Indian statements write it: "1,43,000.50", "₹ 95.61", "(12.5)".
 * Returns null for blanks and anything unclear. Callers must handle null: it never means 0.
 */
export function parseNumber(text: string): number | null {
  const compact = text.replace(/[₹,\s]/g, "");
  const inBrackets = /^\((.+)\)$/.exec(compact); // accounting style for a negative
  const digits = inBrackets ? `-${inBrackets[1]}` : compact;
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(digits) ? Number(digits) : null;
}
