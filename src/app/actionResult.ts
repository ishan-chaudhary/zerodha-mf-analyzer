import "server-only";
import { MongoServerSelectionError } from "mongodb";
import { ExpertError } from "@/agent/expertError";
import { ImportError } from "@/importers/readSheet";
import { NetWorthError } from "@/services/netWorth";
import { DATABASE_DOWN } from "./loadPortfolio";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; message: string };

/** Runs a server action and turns what can go wrong into a message for the screen. */
export async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, message: problemMessage(error) };
  }
}

export function problemMessage(error: unknown): string {
  const isForUser = [ImportError, ExpertError, NetWorthError].some((kind) => error instanceof kind);
  if (isForUser) return (error as Error).message;
  if (error instanceof MongoServerSelectionError) return DATABASE_DOWN;
  console.error("Action failed:", error);
  return "Something went wrong. Your saved data is unchanged.";
}
