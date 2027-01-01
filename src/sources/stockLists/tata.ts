import { fileLinks, getText, monthParts, onlyFrom, type StockListSite } from "./site";

const PAGE = "https://www.tatamutualfund.com/schemes-related/portfolio";

/** One file a month holds every fund. */
export const tata: StockListSite = {
  fundHouse: "Tata Mutual Fund",
  page: PAGE,
  async findFile(_fundName, date, options) {
    const { year, month } = monthParts(date);
    const wanted = new RegExp(`/Monthly Portfolio as on \\w+ ${month},? ${year}`, "i");
    const links = fileLinks(await getText(PAGE, options), PAGE);
    return onlyFrom(
      ["www.tatamutualfund.com"],
      links.find((link) => wanted.test(decodeURI(link))),
    );
  },
};
