import { z } from "zod";
import { getText, monthParts, onlyFrom, postJson, sameName, type StockListSite } from "./site";

const PAGE = "https://www.miraeassetmf.co.in/downloads/portfolio";
const LIST = "https://www.miraeassetmf.co.in/AjaxService/GetDownloadsData";
const Files = z.object({ Data: z.array(z.object({ Title: z.string(), URL: z.string() })).min(1) });

/** The page asks for a list of files, newest first. Each fund has its own. */
export const mirae: StockListSite = {
  fundHouse: "Mirae Asset Mutual Fund",
  page: PAGE,
  async findFile(fundName, date, options) {
    const { year, month } = monthParts(date);
    const ask = { request: { modulename: "portfolio_tab1", pgno: 1, pgsize: 300 } }; // about two months of files
    const reply = await getText(LIST, { ...options, init: postJson(JSON.stringify(ask)) });
    const file = Files.parse(JSON.parse(reply)).Data.find(
      ({ Title }) => Title.includes(`${month} ${year}`) && sameName(Title).includes(`for${sameName(fundName)}`),
    );
    return onlyFrom(["www.miraeassetmf.co.in"], file && new URL(file.URL, PAGE).href);
  },
};
