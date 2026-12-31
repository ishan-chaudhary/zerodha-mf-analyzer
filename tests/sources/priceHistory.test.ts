import { fetchPriceHistory } from "@/sources/priceHistory";

const wait = async () => {};
const reply = (data: unknown, code = 122639) => new Response(JSON.stringify({ meta: { scheme_code: code }, data }));
const good = [{ date: "24-12-2026", nav: "95.64310" }, { date: "23-12-2026", nav: "96.32450" }];

test("returns prices oldest first, leaving out unusable ones", async () => {
  const fetcher = vi.fn(async () =>
    reply([...good, { date: "22-12-2026", nav: "0.00000" }, { date: "31-02-2026", nav: "5" }, { date: "x", nav: "5" }]),
  );
  expect(await fetchPriceHistory("122639", { fetcher, wait })).toEqual([
    { date: "2026-12-23", nav: 96.3245 },
    { date: "2026-12-24", nav: 95.6431 },
  ]);
  expect(fetcher).toHaveBeenCalledWith("https://api.mfapi.in/mf/122639", expect.anything());
});

test("an empty list is a failure and is tried again", async () => {
  const fetcher = vi.fn(async () => reply(good)).mockResolvedValueOnce(reply([]));
  expect(await fetchPriceHistory("122639", { fetcher, wait })).toHaveLength(2);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("gives up after three tries", async () => {
  const fetcher = vi.fn(async () => new Response("", { status: 502 }));
  await expect(fetchPriceHistory("122639", { fetcher, wait })).rejects.toThrow("api.mfapi.in replied with status 502");
  expect(fetcher).toHaveBeenCalledTimes(3);
});

test("rejects prices for another fund", async () => {
  const fetcher = async () => reply(good, 1);
  await expect(fetchPriceHistory("122639", { fetcher, wait })).rejects.toThrow("another fund");
});
