export type PortfolioSummary = {
  invested: number;
  current: number;
  gain: number;
  gainPercent: number | null;
};

/**
 * Adds up a portfolio. It works for one holding too.
 *
 *   gain   = worth now - invested
 *   gain % = gain / invested x 100
 *
 * Example: 13,000 invested and now worth 20,518.30 is a gain of 7,518.30, or 57.83%.
 *
 * This is the total gain since buying. It says nothing about how long it took: 57% in one year and
 * in ten years look the same here. Yearly return (XIRR) answers that, and needs purchase dates.
 */
export function summarise(holdings: { investedValue: number; currentValue: number }[]): PortfolioSummary {
  const invested = round(holdings.reduce((sum, h) => sum + h.investedValue, 0));
  const current = round(holdings.reduce((sum, h) => sum + h.currentValue, 0));
  const gain = round(current - invested);
  return { invested, current, gain, gainPercent: invested > 0 ? round((gain / invested) * 100) : null };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** One row per fund. The same fund can be on two rows of your file, or in several uploads: the last one is kept. */
export const uniqueFunds = <H extends { schemeCode: string }>(holdings: H[]): H[] => [
  ...new Map(holdings.map((holding) => [holding.schemeCode, holding])).values(),
];
