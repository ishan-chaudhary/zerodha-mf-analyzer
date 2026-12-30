import { readFileSync } from "node:fs";
import { getSchemes } from "@/db/schemes";
import { parseNavAll } from "@/sources/amfi";
import { setupTestDb } from "../testDb";

const t = setupTestDb();
const list = parseNavAll(readFileSync("tests/fixtures/navall.txt", "utf8"));
const failing = async () => {
  throw new Error("AMFI is down");
};
const age = (hours: number) =>
  t.db.collection("schemeLists").updateMany({}, { $set: { fetchedAt: new Date(Date.now() - hours * 3_600_000) } });

test("reuses a copy under 24 hours old", async () => {
  const load = vi.fn(async () => list);
  expect(await getSchemes(t.db, load)).toEqual(list);
  await age(23);
  expect(await getSchemes(t.db, load)).toEqual(list);
  expect(load).toHaveBeenCalledTimes(1);
});

test("downloads again after 24 hours", async () => {
  await getSchemes(t.db, async () => list);
  await age(25);
  expect(await getSchemes(t.db, async () => list.slice(0, 1))).toHaveLength(1);
});

test("keeps the old copy when loading fails", async () => {
  await getSchemes(t.db, async () => list);
  await age(25);
  expect(await getSchemes(t.db, failing)).toEqual(list);
});

test("passes the failure on when there is no copy", async () => {
  await expect(getSchemes(t.db, failing)).rejects.toThrow("AMFI is down");
});
