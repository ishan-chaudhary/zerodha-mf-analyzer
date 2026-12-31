"use server";

import { MongoServerSelectionError } from "mongodb";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { ImportError } from "@/importers/readSheet";
import { confirmImport, findSchemes, previewImport, type ConfirmInput, type Preview } from "@/services/importHoldings";
import { refresh } from "@/services/refresh";
import { importStockLists } from "@/services/stockLists";
import type { Scheme } from "@/sources/amfi";
import { DATABASE_DOWN } from "../loadPortfolio";
import { MAX_FILE_BYTES, MAX_STOCK_FILE_BYTES, STOCK_FILE_TOO_LARGE, TOO_LARGE } from "./limits";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; message: string };

export async function previewUpload(form: FormData): Promise<ActionResult<Preview>> {
  return run(async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new ImportError("Choose a file with holdings in it.");
    if (file.size > MAX_FILE_BYTES) throw new ImportError(TOO_LARGE);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const readColumnsAgain = form.get("readColumnsAgain") === "yes";
    return previewImport({ name: file.name, bytes }, { db: await getDb() }, { readColumnsAgain });
  });
}

export async function uploadStockLists(form: FormData): Promise<ActionResult<{ saved: string[]; asOf: string }>> {
  return run(async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new ImportError("Choose a portfolio file.");
    if (file.size > MAX_STOCK_FILE_BYTES) throw new ImportError(STOCK_FILE_TOO_LARGE);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await importStockLists({ name: file.name, bytes }, { db: await getDb() });
    revalidatePath("/", "layout");
    return result;
  });
}

export async function refreshNow(): Promise<ActionResult<{ problems: number }>> {
  return run(async () => {
    const { problems } = await refresh({ db: await getDb() });
    revalidatePath("/", "layout");
    return { problems: problems.length };
  });
}

export async function searchFunds(query: string): Promise<ActionResult<Scheme[]>> {
  return run(async () => findSchemes(String(query).slice(0, 100), { db: await getDb() }));
}

export async function confirmUpload(input: ConfirmInput): Promise<ActionResult<{ alreadySaved: boolean }>> {
  return run(async () => {
    const { alreadySaved } = await confirmImport(input, { db: await getDb() });
    revalidatePath("/", "layout");
    return { alreadySaved };
  });
}

async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof ImportError) return { ok: false, message: error.message };
    if (error instanceof MongoServerSelectionError) return { ok: false, message: DATABASE_DOWN };
    console.error("Data action failed:", error);
    return { ok: false, message: "Something went wrong. Your saved data is unchanged." };
  }
}
