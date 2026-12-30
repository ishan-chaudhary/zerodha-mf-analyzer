import "server-only";
import type { Db } from "mongodb";
import type { ColumnMapping } from "@/importers/mapColumns";

// Remembers what Gemini worked out, so a file with the same columns never needs Gemini again.
type MappingDoc = { _id: string; mapping: ColumnMapping };

const collection = (db: Db) => db.collection<MappingDoc>("columnMappings");
const key = (headers: string[]) => JSON.stringify(headers);

export async function getMapping(db: Db, headers: string[]): Promise<ColumnMapping | null> {
  return (await collection(db).findOne({ _id: key(headers) }))?.mapping ?? null;
}

export async function saveMapping(db: Db, headers: string[], mapping: ColumnMapping): Promise<void> {
  await collection(db).updateOne({ _id: key(headers) }, { $set: { mapping } }, { upsert: true });
}
