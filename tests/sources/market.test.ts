import ExcelJS from "exceljs";
import { fetchCosts, fetchPastPrices } from "@/sources/market";

const wait = async () => {};
const HEADER = "Scheme Code;Scheme Name;Plan;Option;ISIN Div Payout/ISIN Growth;ISIN Div Reinvestment;Net Asset Value;Date";
const prices = (rows: number, date: string) =>
  [HEADER, "Open Ended Schemes ( Equity Scheme - Multi Cap Fund )", ...Array.from({ length: rows }, (_, i) => `${100 + i};Fund ${i};Direct Plan;Growth;INF${i};;${i + 1}.5;${date}`)].join("\r\n");

test("reads the price of every fund on one day", async () => {
  const urls: string[] = [];
  const fetcher = async (url: RequestInfo | URL) => (urls.push(String(url)), new Response(prices(3000, "30-Dec-2021")));
  const { date, navs } = await fetchPastPrices("2021-12-30", { fetcher, wait });
  expect(urls).toEqual(["https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt=30-Dec-2021&todt=30-Dec-2021"]);
  expect(date).toBe("2021-12-30");
  expect(navs.size).toBe(3000);
  expect(navs.get("101")).toBe(2.5);
});

test("goes back to the last working day, when most funds had a price", async () => {
  const fetcher = async (url: RequestInfo | URL) =>
    new Response(String(url).includes("29-Dec-2023") ? prices(3000, "29-Dec-2023") : prices(600, "30-Dec-2023"));
  expect((await fetchPastPrices("2023-12-31", { fetcher, wait })).date).toBe("2023-12-29");
});

test("gives up after a week without enough prices", async () => {
  const fetcher = vi.fn(async () => new Response(prices(10, "30-Dec-2023")));
  await expect(fetchPastPrices("2023-12-31", { fetcher, wait })).rejects.toThrow("no prices");
  expect(fetcher).toHaveBeenCalledTimes(7);
});

async function costFile(rows: unknown[][]) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("One").addRows([["NSDL Scheme Code", "Scheme Name", "TER Date", "Regular Plan - Total TER (%)", "Direct Plan - Total TER (%)"], ...rows, ["Notes about May to March"]]);
  return new Response(await book.xlsx.writeBuffer());
}
const many = Array.from({ length: 1000 }, (_, i) => ["X", `Fund ${i}`, "2026-11-30T00:00:00.000Z", 2, 1]);

test("reads the newest cost of each fund's direct plan", async () => {
  const rows = [["A", "Alpha & Beta Fund", "2026-11-30T00:00:00.000Z", 1.7, 0.71], ["A", "Alpha & Beta Fund", "2026-11-01T00:00:00.000Z", 1.7, 0.9], ["B", "No Direct Fund", "2026-11-30T00:00:00.000Z", 1.7, 0], ...many];
  const costs = await fetchCosts("2026-11", { fetcher: async () => costFile(rows), wait });
  expect(costs.get("alphaandbetafund")).toEqual({ cost: 0.71, date: "2026-11-30" });
  expect(costs.has("nodirectfund")).toBe(false);
});

test("a nearly empty cost file is a failure", async () => {
  await expect(fetchCosts("2026-11", { fetcher: async () => costFile(many.slice(0, 5)), wait })).rejects.toThrow("only 5");
});
