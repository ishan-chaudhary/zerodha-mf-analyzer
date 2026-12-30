import { readFileSync } from "node:fs";
import { getMapping } from "@/db/columnMappings";
import { latestSnapshot } from "@/db/snapshots";
import { confirmImport, previewImport, type Preview } from "@/services/importHoldings";
import { parseNavAll } from "@/sources/amfi";
import { fixtureBytes, goodMapping, modelFailing, modelReturning } from "../helpers";
import { setupTestDb } from "../testDb";

const t = setupTestDb();
const schemes = parseNavAll(readFileSync("tests/fixtures/navall.txt", "utf8"));
const loadSchemes = async () => schemes;
const file = { name: "holdings.csv", bytes: fixtureBytes };
const deps = (llm = modelReturning(goodMapping)) => ({ db: t.db, llm, loadSchemes });

const toConfirm = (preview: Preview, asOf = "2026-12-29") => ({
  asOf,
  fileHash: preview.fileHash,
  rows: preview.rows.map(({ holding, match }) => ({
    holding,
    schemeCode: match.status === "matched" ? match.scheme.schemeCode : "",
  })),
});

test("previews without saving a snapshot", async () => {
  const preview = await previewImport(file, deps());
  expect(preview.rows.map((r) => r.match.status)).toEqual(["matched", "matched", "matched"]);
  expect(preview.summary).toEqual({ invested: 13200, current: 20896.98, gain: 7696.98, gainPercent: 58.31 });
  expect(await latestSnapshot(t.db)).toBeNull();
});

test("a known format imports while Gemini is down", async () => {
  await previewImport(file, deps());
  expect((await previewImport(file, deps(modelFailing()))).rows).toHaveLength(3);
});

test("a new format while Gemini is down gives a clear message", async () => {
  await expect(previewImport(file, deps(modelFailing()))).rejects.toThrow("Gemini could not be reached");
});

test("a mapping that fails the arithmetic check is not remembered", async () => {
  const swapped = modelReturning({ ...goodMapping, averageCost: "LTP", lastPrice: "Avg. cost" });
  await expect(previewImport(file, deps(swapped))).rejects.toThrow("do not add up");
  const headers = ["Instrument", "Qty.", "Avg. cost", "LTP", "Invested", "Cur. val", "P&L", "Net chg.", "Day chg."];
  expect(await getMapping(t.db, headers)).toBeNull();
});

test("explains when the fund list cannot be loaded", async () => {
  const broken = { ...deps(), loadSchemes: async () => Promise.reject(new Error("503")) };
  await expect(previewImport(file, broken)).rejects.toThrow("AMFI's fund list could not be downloaded");
});

test("confirm saves the official id and category", async () => {
  const preview = await previewImport(file, deps());
  expect(await confirmImport(toConfirm(preview), deps())).toMatchObject({ alreadySaved: false });
  const saved = await latestSnapshot(t.db);
  expect(saved).toMatchObject({ asOf: "2026-12-29" });
  expect(saved?.holdings[0]).toMatchObject({
    isin: "INF879O01027", schemeCode: "122639", category: "Equity Scheme - Flexi Cap Fund",
    fundHouse: "PPFAS Mutual Fund", quantity: 100,
  });
});

test("confirming twice saves once", async () => {
  const input = toConfirm(await previewImport(file, deps()));
  await confirmImport(input, deps());
  expect(await confirmImport(input, deps())).toMatchObject({ alreadySaved: true });
});

test("confirm rejects an unknown fund and saves nothing", async () => {
  const input = toConfirm(await previewImport(file, deps()));
  input.rows[1].schemeCode = "000";
  await expect(confirmImport(input, deps())).rejects.toThrow("Choose a fund for Tata ELSS  Tax Saver Fund.");
  expect(await latestSnapshot(t.db)).toBeNull();
});

test("confirm rejects bad dates", async () => {
  const preview = await previewImport(file, deps());
  await expect(confirmImport(toConfirm(preview, "2999-01-01"), deps())).rejects.toThrow(
    "The date cannot be in the future.",
  );
  await expect(confirmImport(toConfirm(preview, "2026-02-31"), deps())).rejects.toThrow("Choose a valid date.");
});

test("confirm rejects tampered input", async () => {
  await expect(confirmImport({ asOf: "2026-12-29", rows: [] } as never, deps())).rejects.toThrow();
  expect(await latestSnapshot(t.db)).toBeNull();
});
