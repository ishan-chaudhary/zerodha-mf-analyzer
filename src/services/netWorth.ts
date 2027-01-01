import "server-only";
import type { Db } from "mongodb";
import { z } from "zod";
import { addUp } from "@/analytics/netWorth";
import { allSources, saveCheck, saveSource, type Source } from "@/db/netWorth";
import { today } from "./importHoldings";

/** A problem to show the user. Its message is written for them. */
export class NetWorthError extends Error {
  override name = "NetWorthError";
}

type Deps = { db: Db };

const amount = z.number().min(0).max(1e12);
const sourceInput = z.object({ name: z.string().max(60), hint: z.string().max(200) });
const checkInput = z.object({
  date: z.iso.date(),
  entries: z.array(z.object({ sourceId: z.string(), worth: amount, invested: amount.nullable() })).min(1),
});

export type SourceInput = z.infer<typeof sourceInput>;
export type CheckInput = z.infer<typeof checkInput>;

const tidy = (text: string) => text.trim().replace(/\s+/g, " ");

/** Adds a source, or brings back a stopped one with the same name. */
export async function addNetWorthSource(input: SourceInput, { db }: Deps): Promise<Source> {
  const parsed = sourceInput.safeParse(input);
  if (!parsed.success) throw new NetWorthError("The name or note is too long.");
  const [name, hint] = [tidy(parsed.data.name), tidy(parsed.data.hint)];
  if (!name) throw new NetWorthError("Give the source a name.");

  const id = name.toLowerCase();
  const saved = (await allSources(db)).find((source) => source.id === id);
  if (saved && !saved.stopped) throw new NetWorthError(`You already have a source called ${saved.name}.`);

  const source = {
    id,
    name,
    hint: hint || (saved?.hint ?? ""),
    stopped: false,
    isPortfolio: saved?.isPortfolio ?? false,
  };
  await saveSource(db, source);
  return source;
}

export async function stopNetWorthSource(id: string, { db }: Deps): Promise<void> {
  const source = (await allSources(db)).find((saved) => saved.id === id);
  if (!source) throw new NetWorthError("That source no longer exists. Reload the page.");
  await saveSource(db, { ...source, stopped: true });
}

/** Saves your net worth on one date. Every source you still track needs a value. */
export async function recordCheck(input: CheckInput, { db }: Deps): Promise<void> {
  const parsed = checkInput.safeParse(input);
  if (!parsed.success) throw new NetWorthError("Check the date and amounts. Amounts must be 0 or more.");
  const { date, entries } = parsed.data;
  if (date > today()) throw new NetWorthError("The date cannot be in the future.");

  const tracked = (await allSources(db)).filter((source) => !source.stopped);
  const given = new Set(entries.map((entry) => entry.sourceId));
  const missing = tracked.filter((source) => !given.has(source.id));
  if (missing.length > 0) throw new NetWorthError(`Enter a value for ${missing.map((s) => s.name).join(", ")}.`);
  if (entries.length !== tracked.length) throw new NetWorthError("Your sources have changed. Reload the page.");

  await saveCheck(db, { date, total: addUp(entries).worth, entries });
}
