import { reviewFunds } from "@/agent/expert";
import { saveReview } from "@/db/reviews";
import { streamExpert } from "../stream";

export async function POST(request: Request) {
  return streamExpert(request, async ({ db, facts, writer }) => {
    // `request.signal` fires when the browser hangs up, for example after "Stop". It then stops
    // Gemini too, instead of using up quota for nobody.
    const verdicts = await reviewFunds(facts, writer, { signal: request.signal });
    if (request.signal.aborted) return; // stopped at the very last moment: what you see stays as it was
    await saveReview(db, verdicts);
  });
}
