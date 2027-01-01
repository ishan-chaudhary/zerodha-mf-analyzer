"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import {
  addNetWorthSource,
  recordCheck,
  stopNetWorthSource,
  type CheckInput,
  type SourceInput,
} from "@/services/netWorth";
import { run, type ActionResult } from "../actionResult";

export async function addSource(input: SourceInput): Promise<ActionResult<null>> {
  return change(async () => void (await addNetWorthSource(input, { db: await getDb() })));
}

export async function stopSource(id: string): Promise<ActionResult<null>> {
  return change(async () => stopNetWorthSource(String(id), { db: await getDb() }));
}

export async function saveNetWorth(input: CheckInput): Promise<ActionResult<null>> {
  return change(async () => recordCheck(input, { db: await getDb() }));
}

const change = (work: () => Promise<void>) =>
  run(async () => {
    await work();
    revalidatePath("/net-worth");
    return null;
  });
