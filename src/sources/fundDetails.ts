import { z } from "zod";
import { getJson, realDate, type SourceOptions } from "./http";

export type FundDetails = {
  /** Yearly cost, in percent of what you hold. */
  expenseRatio: number | null;
  expenseRatioDate: string | null;
  /** Everything invested in the fund by everyone, in crore rupees. */
  sizeCrore: number | null;
};

const text = z.union([z.string(), z.number()]).nullish();
const fundSchema = z.object({
  ISIN: z.string(),
  expense_ratio: text,
  expense_ratio_date: z.string().nullish(),
  aum: text,
});

/** Cost and size, from an unofficial site. Returns null for a fund it doesn't list. */
export async function fetchFundDetails(isin: string, options?: SourceOptions): Promise<FundDetails | null> {
  const read = (body: unknown): FundDetails => {
    const fund = fundSchema.parse(Array.isArray(body) ? body[0] : body);
    if (fund.ISIN !== isin) throw new Error("mf.captnemo.in sent details of another fund");
    const expenseRatio = positive(fund.expense_ratio);
    const size = positive(fund.aum); // in millions of rupees; 1 crore is 10 million
    if (!expenseRatio && !size) throw new Error("mf.captnemo.in sent no cost or size");
    return {
      expenseRatio,
      expenseRatioDate: expenseRatio ? realDate(fund.expense_ratio_date ?? "") : null,
      sizeCrore: size && size / 10,
    };
  };
  return getJson(`https://mf.captnemo.in/kuvera/${encodeURIComponent(isin)}`, read, options);
}

const positive = (value: string | number | null | undefined) => (Number(value) > 0 ? Number(value) : null);
