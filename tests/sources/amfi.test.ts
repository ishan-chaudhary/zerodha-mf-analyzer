import { readFileSync } from "node:fs";
import { fetchSchemes, parseNavAll } from "@/sources/amfi";

const text = readFileSync("tests/fixtures/navall.txt", "utf8");

test("parses id, category, fund house and date", () => {
  expect(parseNavAll(text)).toContainEqual({
    schemeCode: "122639",
    isin: "INF879O01027",
    name: "Parag Parikh Flexi Cap Fund",
    plan: "direct",
    option: "Growth",
    isGrowth: true,
    paysOut: false,
    category: "Equity Scheme - Flexi Cap Fund",
    fundHouse: "PPFAS Mutual Fund",
    nav: 95.6164,
    navDate: "2026-12-29",
  });
});

test("tells dividend and regular plans apart", () => {
  const byCode = new Map(parseNavAll(text).map((s) => [s.schemeCode, s]));
  expect(byCode.get("153964")).toMatchObject({ plan: "direct", isGrowth: false, paysOut: true, isin: "INF879O01308" });
  expect(byCode.get("122640")).toMatchObject({ plan: "regular", isGrowth: true });
});

test("leaves out funds with no price", () => {
  expect(parseNavAll(text).map((s) => s.schemeCode)).not.toContain("999999");
});

test("Cumulative means Growth, and a blank option is left unknown", () => {
  const plan = (option: string) => parseNavAll(`1;INF000000001;-;A;Direct Plan;${option};10;29-Dec-2026`)[0];
  expect(plan("Cumulative")).toMatchObject({ isGrowth: true, paysOut: false });
  expect(plan("")).toMatchObject({ isGrowth: false, paysOut: false });
  expect(plan("Dividend Payout")).toMatchObject({ isGrowth: false, paysOut: true });
});

test("throws when the reply is not the full list, after trying again", async () => {
  const wait = async () => {};
  for (const make of [() => new Response("<html>"), () => new Response(text), () => new Response("", { status: 503 })]) {
    const fetcher = vi.fn(async () => make());
    await expect(fetchSchemes({ fetcher, wait })).rejects.toThrow("AMFI");
    expect(fetcher).toHaveBeenCalledTimes(2);
  }
});
