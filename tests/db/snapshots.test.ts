import { latestSnapshot, saveSnapshot, type SnapshotHolding } from "@/db/snapshots";
import { setupTestDb } from "../testDb";

const t = setupTestDb();
const fund = (schemeCode: string): SnapshotHolding => ({
  fundName: `Fund ${schemeCode}`, isin: `INF${schemeCode}`, schemeCode, category: "Flexi Cap", fundHouse: "PPFAS",
  quantity: 1, averageCost: 1, lastPrice: 2, investedValue: 1, currentValue: 2,
});

test("no uploads yet", async () => {
  expect(await latestSnapshot(t.db)).toBeNull();
});

test("a newer upload hides a sold fund but keeps the old snapshot", async () => {
  await saveSnapshot(t.db, { asOf: "2026-12-01", fileHash: "a", holdings: [fund("1"), fund("2")] });
  await saveSnapshot(t.db, { asOf: "2026-12-08", fileHash: "b", holdings: [fund("1")] });
  expect((await latestSnapshot(t.db))?.holdings).toEqual([fund("1")]);
  const all = await t.db.collection("snapshots").find().sort({ asOf: 1 }).toArray();
  expect(all.map((s) => s.holdings.length)).toEqual([2, 1]);
});

test("the same file on the same date is saved once, even when sent twice at once", async () => {
  const snapshot = { asOf: "2026-12-01", fileHash: "a", holdings: [fund("1")] };
  const [one, two] = await Promise.all([saveSnapshot(t.db, snapshot), saveSnapshot(t.db, snapshot)]);
  expect(one.id).toBe(two.id);
  expect([one.alreadySaved, two.alreadySaved].sort()).toEqual([false, true]);
  expect(await t.db.collection("snapshots").countDocuments()).toBe(1);
});

test("an older date uploaded later does not become the latest", async () => {
  await saveSnapshot(t.db, { asOf: "2026-12-08", fileHash: "b", holdings: [fund("1")] });
  await saveSnapshot(t.db, { asOf: "2026-12-01", fileHash: "a", holdings: [fund("2")] });
  expect((await latestSnapshot(t.db))?.asOf).toBe("2026-12-08");
});

test("two uploads for one date: the later upload wins", async () => {
  await saveSnapshot(t.db, { asOf: "2026-12-01", fileHash: "a", holdings: [fund("1")] });
  await new Promise((r) => setTimeout(r, 5));
  await saveSnapshot(t.db, { asOf: "2026-12-01", fileHash: "b", holdings: [fund("2")] });
  expect((await latestSnapshot(t.db))?.fileHash).toBe("b");
});

test("correcting a fund choice for the same file and date replaces what is shown", async () => {
  const upload = { asOf: "2026-12-01", fileHash: "a" };
  const pause = () => new Promise((r) => setTimeout(r, 5));
  await saveSnapshot(t.db, { ...upload, holdings: [fund("1")] });
  await pause();
  expect(await saveSnapshot(t.db, { ...upload, holdings: [fund("2")] })).toMatchObject({ alreadySaved: false });
  expect((await latestSnapshot(t.db))?.holdings).toEqual([fund("2")]);
  await pause();
  // Going back to the first choice shows it again without storing it twice.
  expect(await saveSnapshot(t.db, { ...upload, holdings: [fund("1")] })).toMatchObject({ alreadySaved: true });
  expect((await latestSnapshot(t.db))?.holdings).toEqual([fund("1")]);
  expect(await t.db.collection("snapshots").countDocuments()).toBe(2);
});
