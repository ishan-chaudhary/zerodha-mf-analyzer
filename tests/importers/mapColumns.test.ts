import { APICallError, LoadAPIKeyError } from "ai";
import { mapColumns } from "@/importers/mapColumns";
import { ImportError, readSheet, type Sheet } from "@/importers/readSheet";
import { fixtureBytes, goodMapping, modelFailing, modelReturning } from "../helpers";

let sheet: Sheet;
beforeAll(async () => {
  sheet = await readSheet("holdings.csv", fixtureBytes);
});

test("returns the mapping", async () => {
  expect(await mapColumns(sheet, modelReturning(goodMapping))).toEqual(goodMapping);
});

test("never sends real data", async () => {
  const model = modelReturning(goodMapping);
  await mapColumns(sheet, model);
  const sent = JSON.stringify(model.doGenerateCalls[0].prompt);
  expect(sent).toContain("Avg. cost");
  for (const cell of sheet.rows.flat().filter((c) => c.length > 2)) expect(sent).not.toContain(cell);
});

test("rejects a column that is not in the file", async () => {
  const model = modelReturning({ ...goodMapping, quantity: "Units" });
  await expect(mapColumns(sheet, model)).rejects.toThrow(ImportError);
});

test("rejects an answer with the wrong shape", async () => {
  await expect(mapColumns(sheet, modelReturning({ hello: 1 }))).rejects.toThrow(
    "Gemini could not work out the columns in this file.",
  );
});

test("explains when Gemini cannot be reached", async () => {
  await expect(mapColumns(sheet, modelFailing())).rejects.toThrow(
    "Gemini could not be reached to read this new file format. Try again in a few minutes.",
  );
});

test("explains when the key is missing", async () => {
  const model = modelFailing(new LoadAPIKeyError({ message: "no key" }));
  await expect(mapColumns(sheet, model)).rejects.toThrow("GOOGLE_GENERATIVE_AI_API_KEY");
});

test.each(["AB1234", "ABCDE1234F", "Client ID", "PAN", "asha@example.com", "9876543210"])(
  "refuses to send a personal detail to Gemini: %s",
  async (detail) => {
    const model = modelReturning(goodMapping);
    const headers = [...sheet.headers, detail];
    await expect(mapColumns({ headers, rows: sheet.rows }, model)).rejects.toThrow("personal details");
    expect(model.doGenerateCalls).toHaveLength(0);
  },
);

test("rejects an answer that overlooks the invested column", async () => {
  const model = modelReturning({ ...goodMapping, investedValue: null });
  await expect(mapColumns(sheet, model)).rejects.toThrow("could not work out the columns");
});

test.each([400, 401, 403])("explains when Gemini rejects the key (%i)", async (statusCode) => {
  const error = new APICallError({ message: "no", url: "https://example.com", requestBodyValues: {}, statusCode });
  await expect(mapColumns(sheet, modelFailing(error))).rejects.toThrow("Check GOOGLE_GENERATIVE_AI_API_KEY");
});
