import "server-only";
import type { Db } from "mongodb";
import type { VerdictPick } from "@/agent/choices";
import type { CheckedQuote } from "@/agent/quotes";
import type { FundFacts } from "@/services/fundFacts";

/** A verdict that passed every check, with the facts it was based on. */
export type SavedVerdict = Omit<VerdictPick, "reasons"> & {
  name: string;
  summary: string;
  reasons: CheckedQuote[];
  wouldChange: string;
  facts: FundFacts;
};

export type Review = { reviewedAt: Date; verdicts: SavedVerdict[] };

/** Each review is added, never replaced, so you can see later how verdicts changed. */
export async function saveReview(db: Db, verdicts: SavedVerdict[]): Promise<void> {
  await db.collection<Review>("reviews").insertOne({ reviewedAt: new Date(), verdicts });
}

export async function latestReview(db: Db): Promise<Review | null> {
  const [review] = await db.collection<Review>("reviews").find().sort({ reviewedAt: -1 }).limit(1).toArray();
  return review ? { reviewedAt: review.reviewedAt, verdicts: review.verdicts } : null;
}
