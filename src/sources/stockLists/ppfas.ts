import { fileLinks, getText, monthParts, onlyFrom, type StockListSite } from "./site";

const PAGE = "https://amc.ppfas.com/downloads/portfolio-disclosure/";

// Each fund has its own file, named with a short code.
const CODES: [RegExp, string][] = [
  [/flexi cap/i, "PPFCF"],
  [/tax saver/i, "PPTSF"],
  [/conservative hybrid/i, "PPCHF"],
  [/large cap/i, "PPLCF"],
];

export const ppfas: StockListSite = {
  fundHouse: "PPFAS Mutual Fund",
  page: PAGE,
  async findFile(fundName, date, options) {
    const { year, month, day } = monthParts(date);
    const code = CODES.find(([name]) => name.test(fundName))?.[1];
    const links = fileLinks(await getText(PAGE, options), PAGE);
    const file = links.find((link) => link.includes(`/${code}_`) && link.includes(`${month}_${day}_${year}.xlsx`));
    return onlyFrom(["amc.ppfas.com"], file);
  },
};
