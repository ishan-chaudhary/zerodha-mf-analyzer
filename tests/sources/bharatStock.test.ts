import { bharatStockLoader } from "@/sources/bharatStock";

const MONTH = "2026-11-30";
const row = (isin: string | null, pct_of_aum: number, instrument_type = "EQUITY", company_name = `Company ${isin}`) => ({
  isin, pct_of_aum, instrument_type, company_name, symbol: null,
});
const ONE = "INE040A01034";
const TWO = "INE002A01018";
const scheme = (scheme_name: string, latest_month = "2026-11", former_names: { name: string }[] = []) => ({ scheme_name, latest_month, former_names });

type Reply = { schemes?: ReturnType<typeof scheme>[]; rows?: ReturnType<typeof row>[]; date?: string; total?: number; status?: number };

/** A pretend BharatStock that pages like the real one. */
function api({ schemes = [scheme("HDFC Mid Cap Fund")], rows = [row(ONE, 60), row(null, 40, "CASH")], date = "2026-11-01", total = rows.length, status = 200 }: Reply = {}) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const fetcher = (async (address: string, init?: RequestInit) => {
    const url = new URL(address);
    calls.push({ url, init });
    if (status !== 200) return new Response("{}", { status });
    if (url.pathname === "/v1/mf/portfolios") return Response.json({ total: schemes.length, data: schemes });
    const page = Number(url.searchParams.get("page"));
    return Response.json({
      portfolio_date: date,
      data: rows.slice((page - 1) * 100, page * 100),
      pagination: { page, total_items: total, total_pages: Math.ceil(total / 100) },
    });
  }) as typeof fetch;
  return { calls, load: bharatStockLoader("test-key", { fetcher, wait: async () => {} }) };
}
const mid = (reply?: Reply) => api(reply).load("HDFC Mid Cap Fund", "HDFC Mutual Fund", MONTH);

test("gives the shares a fund held, dated the end of the month, and leaves out the rest", async () => {
  const rows = [row(TWO, 20), row(ONE, 50), row("US02079K3059", 5, "FOREIGN_EQUITY"), row("INE040A08011", 15, "DEBT"), row(null, 10, "CASH")];
  const list = await mid({ rows });
  expect(list).toMatchObject({ asOf: MONTH, source: "https://bharatstockapi.com" });
  expect(list?.stocks.map((s) => [s.isin, s.weight])).toEqual([[ONE, 50], [TWO, 20], ["US02079K3059", 5]]);
});

test("a future the fund has sold counts against its shares, as in the fund houses' files", async () => {
  const list = await mid({ rows: [row(ONE, 60), row(ONE, -10, "DERIVATIVE"), row(null, 40, "CASH")] });
  expect(list?.stocks).toMatchObject([{ isin: ONE, weight: 50 }]);
});

test("reads every page", async () => {
  const isin = (i: number) => `INE${String(i).padStart(4, "0")}01011`;
  const { calls, load } = api({ rows: Array.from({ length: 125 }, (_, i) => row(isin(i), 0.8)) });
  expect((await load("HDFC Mid Cap Fund", "HDFC Mutual Fund", MONTH))?.stocks).toHaveLength(125);
  expect(calls.map(({ url }) => url.searchParams.get("page"))).toEqual([null, "1", "2"]);
});

test("asks once for a fund house's names, however many funds need it, to save the daily limit", async () => {
  const { calls, load } = api({ schemes: [scheme("HDFC Mid Cap Fund"), scheme("HDFC ELSS - Tax Saver Fund")] });
  await Promise.all(["HDFC Mid Cap Fund", "HDFC ELSS Tax Saver"].map((name) => load(name, "HDFC Mutual Fund", MONTH)));
  expect(calls.filter(({ url }) => url.pathname === "/v1/mf/portfolios")).toHaveLength(1);
  expect(calls.at(-1)?.url.pathname).toBe("/v1/mf/portfolios/HDFC%20ELSS%20-%20Tax%20Saver%20Fund/holdings");
});

test("sends the key in a header, never in the address, and never on to another site", async () => {
  const { calls, load } = api();
  await load("HDFC Mid Cap Fund", "HDFC Mutual Fund", MONTH);
  for (const { url, init } of calls) {
    expect(url.origin).toBe("https://bharatstockapi.com");
    expect(url.href).not.toContain("test-key");
    expect(init).toMatchObject({ headers: { "X-API-Key": "test-key" }, redirect: "error" });
  }
});

test("finds a renamed fund by its old name, but never a fund with a similar name", async () => {
  expect(await mid({ schemes: [scheme("HDFC New Name Fund", "2026-11", [{ name: "HDFC Mid Cap Fund" }])] })).not.toBeNull();
  await expect(mid({ schemes: [scheme("HDFC Large and Mid Cap Fund")] })).rejects.toThrow("BharatStock does not list HDFC Mid Cap Fund");
});

test("a month that isn't out yet is null, and costs no more requests", async () => {
  const { calls, load } = api({ schemes: [scheme("HDFC Mid Cap Fund", "2026-10")] });
  expect(await load("HDFC Mid Cap Fund", "HDFC Mutual Fund", MONTH)).toBeNull();
  expect(calls).toHaveLength(1);
});

test("refuses a list that is incomplete, for another month, or without shares", async () => {
  await expect(mid({ rows: [row(ONE, 60)] })).rejects.toThrow("add up to 60%");
  await expect(mid({ total: 5 })).rejects.toThrow("2 of 5");
  await expect(mid({ date: "2026-10-01" })).rejects.toThrow("2026-10");
  await expect(mid({ rows: [row(null, 100, "CASH")] })).rejects.toThrow("no shares");
});

test("says what to do about a wrong key or a used-up limit, without asking again", async () => {
  for (const [status, message] of [[401, "BHARATSTOCK_API_KEY"], [403, "BHARATSTOCK_API_KEY"], [429, "tomorrow"]] as const) {
    const { calls, load } = api({ status });
    await expect(load("HDFC Mid Cap Fund", "HDFC Mutual Fund", MONTH)).rejects.toThrow(message);
    expect(calls).toHaveLength(1);
  }
});

test("a reply that no longer looks the same is a failure", async () => {
  const fetcher = (async () => Response.json({ hello: 1 })) as unknown as typeof fetch;
  await expect(bharatStockLoader("k", { fetcher, wait: async () => {} })("HDFC Mid Cap Fund", "HDFC Mutual Fund", MONTH)).rejects.toThrow("changed");
});
