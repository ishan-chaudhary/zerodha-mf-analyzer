import "server-only";
import { createUIMessageStream, createUIMessageStreamResponse, type UIMessageStreamWriter } from "ai";
import type { Db } from "mongodb";
import { ExpertError } from "@/agent/expertError";
import type { ExpertMessage } from "@/agent/messages";
import { problemMessage } from "@/app/actionResult";
import { getDb } from "@/db/client";
import { loadFacts, type FundFacts } from "@/services/fundFacts";

type Work = (tools: { db: Db; facts: FundFacts[]; writer: UIMessageStreamWriter<ExpertMessage> }) => Promise<unknown>;

/**
 * Answers a request with a stream that `useChat` in the browser understands.
 *
 * WHY A ROUTE AND NOT A SERVER ACTION
 * The rest of the app uses server actions, which reply once, at the end. `useChat` expects a URL it
 * can POST to, and reads the reply bit by bit.
 *
 * HOW THE PIECES FIT
 *   - `createUIMessageStream` makes the stream and hands you its `writer`. `writer.write` adds one
 *     piece, `writer.merge` pours in another stream, such as what `streamText` produces.
 *   - `createUIMessageStreamResponse` wraps it in a normal web `Response`. The format is server-sent
 *     events: lines of `data: {...}`. You can read them in the Network tab of your browser.
 *   - When `execute` throws, `onError` picks the text the browser gets. By default that is only
 *     "An error occurred.", so that nothing internal leaks out.
 */
export function streamExpert(request: Request, work: Work): Response {
  // Server actions refuse calls from other websites by themselves. A route has to do it: otherwise
  // any page open in your browser could use up your Gemini quota.
  if (request.headers.get("sec-fetch-site") !== "same-origin") return new Response("Forbidden", { status: 403 });

  const stream = createUIMessageStream<ExpertMessage>({
    execute: async ({ writer }) => {
      const db = await getDb();
      const facts = await loadFacts(db);
      if (facts.length === 0) throw new ExpertError("Upload your holdings on the Data page first.");
      await work({ db, facts, writer });
    },
    onError: problemMessage,
  });
  return createUIMessageStreamResponse({ stream });
}
