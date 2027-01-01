import { allChecks, allSources } from "@/db/netWorth";
import { addNetWorthSource, recordCheck, stopNetWorthSource } from "@/services/netWorth";
import { setupTestDb } from "../testDb";

const t = setupTestDb();
const add = (name: string) => addNetWorthSource({ name, hint: "" }, { db: t.db });
const entry = (sourceId: string, worth: number, invested: number | null = null) => ({ sourceId, worth, invested });

test("sources keep the order they were added in", async () => {
  await add("Pension");
  await addNetWorthSource({ name: "  Bank   deposit ", hint: " Bank app " }, { db: t.db });
  expect(await allSources(t.db)).toMatchObject([
    { name: "Pension", stopped: false },
    { name: "Bank deposit", hint: "Bank app", stopped: false },
  ]);
});

test("refuses an empty name and a name that is already there", async () => {
  await add("PPF");
  await expect(add("  ")).rejects.toThrow("Give the source a name");
  await expect(add(" ppf ")).rejects.toThrow("already have a source called PPF");
});

test("a stopped source comes back when it is added again", async () => {
  const { id } = await add("PPF");
  await stopNetWorthSource(id, { db: t.db });
  expect((await allSources(t.db))[0].stopped).toBe(true);
  await add("PPF");
  expect(await allSources(t.db)).toMatchObject([{ id, stopped: false }]);
});

test("saves a check with its total, oldest first", async () => {
  const [a, b] = [await add("A"), await add("B")];
  await recordCheck({ date: "2026-02-01", entries: [entry(a.id, 100.1, 80), entry(b.id, 50.2)] }, { db: t.db });
  await recordCheck({ date: "2026-01-01", entries: [entry(a.id, 90), entry(b.id, 0)] }, { db: t.db });
  expect(await allChecks(t.db)).toEqual([
    { date: "2026-01-01", total: 90, entries: [entry(a.id, 90), entry(b.id, 0)] },
    { date: "2026-02-01", total: 150.3, entries: [entry(a.id, 100.1, 80), entry(b.id, 50.2)] },
  ]);
});

test("a second check on the same date replaces the first", async () => {
  const { id } = await add("A");
  await recordCheck({ date: "2026-02-01", entries: [entry(id, 1)] }, { db: t.db });
  await recordCheck({ date: "2026-02-01", entries: [entry(id, 2)] }, { db: t.db });
  expect(await allChecks(t.db)).toMatchObject([{ total: 2 }]);
});

test("refuses a check that leaves a source out, so the total never drops by accident", async () => {
  const { id } = await add("A");
  await add("B");
  await expect(recordCheck({ date: "2026-02-01", entries: [entry(id, 1)] }, { db: t.db })).rejects.toThrow("B");
  expect(await allChecks(t.db)).toEqual([]);
});

test("a stopped source is not asked for", async () => {
  const [a, b] = [await add("A"), await add("B")];
  await stopNetWorthSource(b.id, { db: t.db });
  await recordCheck({ date: "2026-02-01", entries: [entry(a.id, 1)] }, { db: t.db });
  await expect(
    recordCheck({ date: "2026-02-02", entries: [entry(a.id, 1), entry(b.id, 1)] }, { db: t.db }),
  ).rejects.toThrow();
});

test.each([
  ["a negative amount", "2026-02-01", -1],
  ["something that is not a number", "2026-02-01", NaN],
  ["a date in the future", "2999-01-01", 1],
  ["a date that does not exist", "2026-02-31", 1],
])("refuses %s", async (_, date, worth) => {
  const { id } = await add("A");
  await expect(recordCheck({ date, entries: [entry(id, worth)] }, { db: t.db })).rejects.toThrow();
  expect(await allChecks(t.db)).toEqual([]);
});

test("refuses the same source twice", async () => {
  const { id } = await add("A");
  await expect(
    recordCheck({ date: "2026-02-01", entries: [entry(id, 1), entry(id, 1)] }, { db: t.db }),
  ).rejects.toThrow();
});
