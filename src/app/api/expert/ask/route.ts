import { askExpert } from "@/agent/expert";
import { ExpertError } from "@/agent/expertError";
import { latestReview } from "@/db/reviews";
import { streamExpert } from "../stream";

const MAX_QUESTION = 500;

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  return streamExpert(request, async ({ db, facts, writer }) => {
    const question = body && typeof body === "object" && "question" in body ? String(body.question).trim() : "";
    if (!question) throw new ExpertError("Type a question first.");
    if (question.length > MAX_QUESTION) throw new ExpertError(`Keep your question under ${MAX_QUESTION} characters.`);
    await askExpert(question, facts, await latestReview(db), writer, { signal: request.signal });
  });
}
