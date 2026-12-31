"use server";

import { revalidatePath } from "next/cache";
import { askExpert, ExpertError, reviewFunds, type ExpertAnswer } from "@/agent/expert";
import { getDb } from "@/db/client";
import { latestReview, saveReview } from "@/db/reviews";
import { loadFacts } from "@/services/fundFacts";
import { run, type ActionResult } from "../actionResult";

const MAX_QUESTION = 500;

export async function reviewNow(): Promise<ActionResult<null>> {
  return run(async () => {
    const db = await getDb();
    const verdicts = await reviewFunds(await factsOrThrow(db)); // throws if anything fails its checks
    await saveReview(db, verdicts);
    revalidatePath("/", "layout");
    return null;
  });
}

export async function ask(question: string): Promise<ActionResult<ExpertAnswer>> {
  return run(async () => {
    const text = String(question).trim();
    if (!text) throw new ExpertError("Type a question first.");
    if (text.length > MAX_QUESTION) throw new ExpertError(`Keep your question under ${MAX_QUESTION} characters.`);
    const db = await getDb();
    return askExpert(text, await factsOrThrow(db), await latestReview(db));
  });
}

async function factsOrThrow(db: Awaited<ReturnType<typeof getDb>>) {
  const facts = await loadFacts(db);
  if (facts.length === 0) throw new ExpertError("Upload your holdings on the Data page first.");
  return facts;
}
