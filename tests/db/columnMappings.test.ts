import { getMapping, saveMapping } from "@/db/columnMappings";
import { goodMapping } from "../helpers";
import { setupTestDb } from "../testDb";

const t = setupTestDb();

test("a mapping is found again for the same headers only", async () => {
  await saveMapping(t.db, ["Instrument", "Qty."], goodMapping);
  expect(await getMapping(t.db, ["Instrument", "Qty."])).toEqual(goodMapping);
  expect(await getMapping(t.db, ["Qty.", "Instrument"])).toBeNull();
  expect(await getMapping(t.db, ["Instrument"])).toBeNull();
});

test("saving again replaces the old mapping", async () => {
  await saveMapping(t.db, ["A"], goodMapping);
  await saveMapping(t.db, ["A"], { ...goodMapping, isin: "ISIN" });
  expect((await getMapping(t.db, ["A"]))?.isin).toBe("ISIN");
});
