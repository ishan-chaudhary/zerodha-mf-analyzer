import { siteFor } from "@/sources/stockLists";

const MONTH = "2026-11-30";
type Call = { url: string; init?: RequestInit };

/** A pretend site: always gives this reply, and notes what it was asked. */
function site(body: string, calls: Call[] = []) {
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(body);
  }) as typeof fetch;
  return { fetcher, wait: async () => {} };
}
const find = (fundHouse: string, fundName: string, body: string, calls?: Call[]) =>
  siteFor(fundHouse).findFile!(fundName, MONTH, site(body, calls));

test("PPFAS: takes the fund's own file for the month", async () => {
  const link = (code: string, month: string) =>
    `<a href="/downloads/portfolio-disclosure/2026/${code}_PPFAS_Monthly_Portfolio_Report_${month}_2026.xlsx?09122026">x</a>`;
  const page = link("PPLF", "November_30") + link("PPFCF", "October_31") + link("PPFCF", "November_30");
  expect(await find("PPFAS Mutual Fund", "Parag Parikh Flexi Cap Fund", page)).toBe(
    "https://amc.ppfas.com/downloads/portfolio-disclosure/2026/PPFCF_PPFAS_Monthly_Portfolio_Report_November_30_2026.xlsx?09122026",
  );
  expect(await find("PPFAS Mutual Fund", "Parag Parikh Flexi Cap Fund", link("PPLF", "November_30"))).toBeNull();
});

test("Tata: one file holds every fund", async () => {
  const file = (name: string) => `\\"https://www.tatamutualfund.com/system/files/2026-12/${name}\\"`;
  const page = file("Debt%20Index%20Replication%20Factor%20as%20on%2030th%20November%202026.xlsx") +
    file("Monthly%20Portfolio%20as%20on%2031st%20October%202026.xlsx") +
    file("Monthly%20Portfolio%20as%20on%2030th%20November%202026.xlsx");
  expect(await find("Tata Mutual Fund", "Tata ELSS", page)).toBe(
    "https://www.tatamutualfund.com/system/files/2026-12/Monthly%20Portfolio%20as%20on%2030th%20November%202026.xlsx",
  );
});

test("Zerodha: knows the code of its ELSS fund, and handles spaces in links", async () => {
  const file = (name: string) => `"url":"https://assets.zerodhafundhouse.com/statutory-reports/portfolio-disclosures/${name}.xlsx"`;
  const page = file("ZELSS - Monthly Portfolio October 2026") + file("ZN250 - Monthly Portfolio November 2026") +
    file("ZELSS - Monthly Portfolio November 2026");
  expect(await find("Zerodha CASE Mutual Fund", "Zerodha CASE ELSS Tax Saver Nifty LargeMidcap 250 Index Fund", page)).toBe(
    "https://assets.zerodhafundhouse.com/statutory-reports/portfolio-disclosures/ZELSS%20-%20Monthly%20Portfolio%20November%202026.xlsx",
  );
  expect(await find("Zerodha CASE Mutual Fund", "Zerodha CASE Some New Fund", page)).toBeNull();
});

test("Quant: asks for the year's list", async () => {
  const calls: Call[] = [];
  const list = JSON.stringify({
    d: "<a href='/Admin/disclouser/Monthly_Portfolio_Dec.xlsx'>December 2026</a><a href='/Admin/disclouser/Monthly_Portfolio_Nov_30112026.xlsx'>November 2026</a>",
  });
  expect(await find("quant Mutual Fund", "Quant Small Cap Fund", list, calls)).toBe(
    "https://quantmutual.com/Admin/disclouser/Monthly_Portfolio_Nov_30112026.xlsx",
  );
  expect(calls[0].init).toMatchObject({ method: "POST", body: "{id:'2026',cat:'MONTHLY PORTFOLIO'}" });
});

test("SBI: takes the file with all funds", async () => {
  const calls: Call[] = [];
  const link = (name: string) => `<a href="https://www.sbimf.com/docs/default-source/scheme-portfolios/${name}.xlsx?sfvrsn=1_2">x</a>`;
  const list = link("sbi-contra-fund-monthly-portfolio---november-2026") + link("all-schemes-monthly-portfolio---as-on-30th-november-2026178a56e5-b4b8");
  expect(await find("SBI Mutual Fund", "SBI CONTRA FUND", list, calls)).toBe(
    "https://www.sbimf.com/docs/default-source/scheme-portfolios/all-schemes-monthly-portfolio---as-on-30th-november-2026178a56e5-b4b8.xlsx?sfvrsn=1_2",
  );
  expect(JSON.parse(String(calls[0].init?.body))).toEqual({ FundId: 0, PSYear: "2026", PSMonth: "November", PSFrequency: "Monthly" });
});

test("Mirae: finds the fund by its title", async () => {
  const row = (fund: string, day: string, URL: string) => ({ Title: `Portfolio Details as on ${day} 2026 for ${fund}`, URL });
  const list = JSON.stringify({
    Data: [
      row("Mirae Asset ELSS Tax Saver Fund", "31st October", "/docs/a.xlsx"),
      row("Mirae Asset Large Cap Fund", "30th November", "/docs/b.xlsx"),
      row("Mirae Asset ELSS Tax Saver Fund", "30th November", "/docs/c.xlsx"),
    ],
  });
  expect(await find("Mirae Asset Mutual Fund", "Mirae Asset ELSS Tax Saver Fund", list)).toBe("https://www.miraeassetmf.co.in/docs/c.xlsx");
});

test("UTI: a zip with every fund", async () => {
  const url = "https://d3ce1o48hc5oli.cloudfront.net/s3fs-public/2026-12/portfolios.zip?VersionId=1";
  const calls: Call[] = [];
  expect(await find("UTI Mutual Fund", "UTI Nifty", JSON.stringify({ rows: [{ url, name: "Consolidated Portfolio November 2026" }] }), calls)).toBe(url);
  expect(calls[0].url).toContain("year=2026&month=November");
  expect(await find("UTI Mutual Fund", "UTI Nifty", JSON.stringify({ rows: [] }))).toBeNull();
});

test("never follows a link to another site", async () => {
  const list = JSON.stringify({ rows: [{ url: "http://localhost:27017/x.zip", name: "x" }] });
  await expect(find("UTI Mutual Fund", "UTI Nifty", list)).rejects.toThrow("unexpected");
});

test("a page that no longer looks the same is a failure, not an empty answer", async () => {
  await expect(find("UTI Mutual Fund", "UTI Nifty", JSON.stringify({ error: "x" }))).rejects.toThrow();
  await expect(find("PPFAS Mutual Fund", "Parag Parikh Flexi Cap Fund", "<html>Maintenance</html>")).rejects.toThrow("no portfolio files");
});

test("fund houses that block scripts, and unknown ones, give a page and no automatic download", () => {
  for (const house of ["HDFC Mutual Fund", "Axis Mutual Fund", "Bandhan Mutual Fund", "Some New Mutual Fund"]) {
    expect(siteFor(house).findFile).toBeUndefined();
    expect(siteFor(house).page).toMatch(/^https:/);
  }
});
