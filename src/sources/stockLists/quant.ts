import { z } from "zod";
import { getText, monthParts, onlyFrom, postJson, type StockListSite } from "./site";

const PAGE = "https://quantmutual.com/statutory-disclosures";
const LIST = "https://quantmutual.com/statutorydisclosures.aspx/displaydisclouser"; // their spelling

/** The page asks for one year's links. One file a month holds every fund. */
export const quant: StockListSite = {
  fundHouse: "quant Mutual Fund",
  page: PAGE,
  async findFile(_fundName, date, options) {
    const { year, month } = monthParts(date);
    const reply = await getText(LIST, { ...options, init: postJson(`{id:'${year}',cat:'MONTHLY PORTFOLIO'}`) });
    const links = z.object({ d: z.string() }).parse(JSON.parse(reply)).d;
    const file = new RegExp(`href=['"]([^'"]+\\.xlsx)['"][^>]*>\\s*${month} ${year}`, "i").exec(links)?.[1];
    return onlyFrom(["quantmutual.com"], file && new URL(file, PAGE).href);
  },
};
