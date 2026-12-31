import { z } from "zod";
import { getText, monthParts, onlyFrom, type StockListSite } from "./site";

const LIST = "https://www.utimf.com/api/get-consolidate-portfolio-disclosure";
const Files = z.object({ rows: z.array(z.object({ url: z.string() })) });

/** One zip a month holds every fund. */
export const uti: StockListSite = {
  fundHouse: "UTI Mutual Fund",
  page: "https://www.utimf.com/downloads/consolidate-all-portfolio-disclosure",
  async findFile(_fundName, date, options) {
    const { year, month } = monthParts(date);
    const reply = await getText(`${LIST}?year=${year}&month=${month}`, options);
    return onlyFrom(["d3ce1o48hc5oli.cloudfront.net"], Files.parse(JSON.parse(reply)).rows[0]?.url);
  },
};
