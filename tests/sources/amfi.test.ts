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
    category: "Equity Scheme - Flexi Cap Fund",
    fundHouse: "PPFAS Mutual Fund",
    nav: 95.6164,
    navDate: "2026-12-29",
  });
});

test("tells dividend and regular plans apart", () => {
  const byCode = new Map(parseNavAll(text).map((s) => [s.schemeCode, s]));
  expect(byCode.get("153964")).toMatchObject({ plan: "direct", isGrowth: false, isin: "INF879O01308" });
  expect(byCode.get("122640")).toMatchObject({ plan: "regular", isGrowth: true });
});

test("leaves out funds with no price", () => {
  expect(parseNavAll(text).map((s) => s.schemeCode)).not.toContain("999999");
});

test("throws when the reply is not the full list", async () => {
  await expect(fetchSchemes(async () => new Response("<html>"))).rejects.toThrow("AMFI");
  await expect(fetchSchemes(async () => new Response(text))).rejects.toThrow("AMFI");
  await expect(fetchSchemes(async () => new Response("", { status: 503 }))).rejects.toThrow("AMFI");
});
