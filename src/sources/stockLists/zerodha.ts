import { fileLinks, getText, monthParts, onlyFrom, type StockListSite } from "./site";

const PAGE = "https://www.zerodhafundhouse.com/resources/disclosures/";

// Each fund has its own file, named with a code the page doesn't explain. Add a fund's code here
// after opening its file. A wrong code does no harm: the file is only used if it names the fund.
const CODES: [RegExp, string][] = [[/ELSS Tax Saver/i, "ZELSS"]];

export const zerodha: StockListSite = {
  fundHouse: "Zerodha CASE Mutual Fund",
  page: PAGE,
  async findFile(fundName, date, options) {
    const { year, month } = monthParts(date);
    const code = CODES.find(([name]) => name.test(fundName))?.[1];
    if (!code) return null;
    const wanted = new RegExp(`/${code} ?- ?Monthly Portfolio ${month} ${year}`, "i");
    const links = fileLinks(await getText(PAGE, options), PAGE);
    return onlyFrom(
      ["assets.zerodhafundhouse.com"],
      links.find((link) => wanted.test(decodeURI(link))),
    );
  },
};
