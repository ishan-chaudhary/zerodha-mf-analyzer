import { fetchFundDetails } from "@/sources/fundDetails";

const wait = async () => {};
const fund = { ISIN: "INF879O01027", expense_ratio: "0.68", expense_ratio_date: "2026-11-30", aum: 1615620 };
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

test("reads cost and size, from an object or a list of one", async () => {
  const expected = { expenseRatio: 0.68, expenseRatioDate: "2026-11-30", sizeCrore: 161562 };
  expect(await fetchFundDetails("INF879O01027", { fetcher: reply(fund), wait })).toEqual(expected);
  expect(await fetchFundDetails("INF879O01027", { fetcher: reply([fund]), wait })).toEqual(expected);
});

test("missing values are null, not 0", async () => {
  const fetcher = reply({ ISIN: "INF879O01027", expense_ratio: "", expense_ratio_date: "2026-11-30", aum: 100 });
  expect(await fetchFundDetails("INF879O01027", { fetcher, wait })).toEqual({
    expenseRatio: null, expenseRatioDate: null, sizeCrore: 10,
  });
});

test("a reply with no values at all is a failure", async () => {
  const fetcher = vi.fn(reply({ ISIN: "INF879O01027", expense_ratio: "", aum: null }));
  await expect(fetchFundDetails("INF879O01027", { fetcher, wait })).rejects.toThrow("sent no cost or size");
  expect(fetcher).toHaveBeenCalledTimes(3);
});

test("a fund the site doesn't list is null, without retrying", async () => {
  const fetcher = vi.fn(reply({ error: "Invalid ISIN" }, 404));
  expect(await fetchFundDetails("INF879O01027", { fetcher, wait })).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("rejects details of another fund", async () => {
  await expect(fetchFundDetails("INF000000000", { fetcher: reply(fund), wait })).rejects.toThrow("another fund");
});
