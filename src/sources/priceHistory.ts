import { z } from "zod";
import type { Price } from "@/analytics/returns";
import { getJson, realDate, type SourceOptions } from "./http";

const replySchema = z.object({
  meta: z.object({ scheme_code: z.coerce.string() }),
  data: z.array(z.object({ date: z.string(), nav: z.string() })),
});

/** Every daily price of a fund since it began, oldest first. It can be a few days behind AMFI. */
export async function fetchPriceHistory(schemeCode: string, options?: SourceOptions): Promise<Price[]> {
  const read = (body: unknown) => {
    const { meta, data } = replySchema.parse(body);
    if (meta.scheme_code !== schemeCode) throw new Error("api.mfapi.in sent prices for another fund");

    const prices = data.flatMap(({ date, nav }) => {
      const isoDate = realDate(date.split("-").reverse().join("-")); // it writes 24-12-2026
      return isoDate && Number(nav) > 0 ? [{ date: isoDate, nav: Number(nav) }] : [];
    });
    // This site sometimes sends an empty list for a fund it does have.
    if (prices.length === 0) throw new Error("api.mfapi.in sent no prices");
    return prices.sort((a, b) => a.date.localeCompare(b.date));
  };

  const prices = await getJson(`https://api.mfapi.in/mf/${encodeURIComponent(schemeCode)}`, read, options);
  if (!prices) throw new Error("api.mfapi.in does not list this fund");
  return prices;
}
