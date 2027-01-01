import { mirae } from "./mirae";
import { ppfas } from "./ppfas";
import { quant } from "./quant";
import { sbi } from "./sbi";
import type { StockListSite } from "./site";
import { tata } from "./tata";
import { uti } from "./uti";
import { zerodha } from "./zerodha";

/** To add a fund house: write its file next to these, then list it here. */
const SITES: StockListSite[] = [
  mirae,
  ppfas,
  quant,
  sbi,
  tata,
  uti,
  zerodha,
  // These don't let scripts download, so BharatStock is used, or the page and an upload button. Checked 31 Dec 2026.
  { fundHouse: "HDFC Mutual Fund", page: "https://www.hdfcfund.com/statutory-disclosure/portfolio/monthly-portfolio" },
  { fundHouse: "Axis Mutual Fund", page: "https://www.axismf.com/statutory-disclosures" },
  { fundHouse: "Bandhan Mutual Fund", page: "https://bandhanmutual.com/downloads/portfolio-summary/monthly" },
];

// AMFI's own directory of every fund house's portfolio page.
const DIRECTORY = "https://www.amfiindia.com/online-center/portfolio-disclosure";

export const siteFor = (fundHouse: string): StockListSite =>
  SITES.find((site) => site.fundHouse.toLowerCase() === fundHouse.toLowerCase()) ?? { fundHouse, page: DIRECTORY };

export type { StockListSite };
