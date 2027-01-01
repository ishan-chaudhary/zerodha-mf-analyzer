import { fileLinks, getText, monthParts, onlyFrom, postJson, type StockListSite } from "./site";

const PAGE = "https://www.sbimf.com/portfolios";
const LIST = "https://www.sbimf.com/ajaxcall/CMS/GetSchemePortfolioSheets";

/** The page asks for one month's links. The first is a file with every fund. */
export const sbi: StockListSite = {
  fundHouse: "SBI Mutual Fund",
  page: PAGE,
  async findFile(_fundName, date, options) {
    const { year, month } = monthParts(date);
    const ask = JSON.stringify({ FundId: 0, PSYear: year, PSMonth: month, PSFrequency: "Monthly" });
    const reply = await getText(LIST, { ...options, init: postJson(ask) });
    if (/no records found/i.test(reply)) return null;
    const wanted = new RegExp(`/all-schemes-monthly-portfolio.*${month}-${year}`, "i");
    return onlyFrom(
      ["www.sbimf.com"],
      fileLinks(reply, PAGE).find((link) => wanted.test(link)),
    );
  },
};
