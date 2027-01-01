import {
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  ToolChoiceViolationError,
  type ModelMessage,
  type UIMessageStreamWriter,
} from "ai";
import { ExpertError } from "./expertError";
import { geminiProblem } from "./geminiProblem";
import type { ExpertMessage } from "./messages";

const MAX_ATTEMPTS = 3;

type Attempt = {
  prompt: string;
  run: (messages: ModelMessage[]) => Promise<{ problems: string[]; said: ModelMessage[] }>;
  retry: (problems: string[]) => string;
  failed: () => string;
  signal?: AbortSignal;
  writer: UIMessageStreamWriter<ExpertMessage>;
};

/**
 * Runs the expert, and up to two times more if its answer has problems.
 *
 * A model remembers nothing between calls. To have it correct itself you send the whole conversation
 * again: your prompt, everything it said (`responseMessages`, tool calls and results included), and
 * then your new message.
 */
export async function withCorrections({ prompt, run, retry, failed, signal, writer }: Attempt): Promise<void> {
  const start: ModelMessage[] = [{ role: "user", content: prompt }];
  let messages = start;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const { problems, said } = await run(messages);
      if (problems.length === 0) return;
      console.warn(`[expert] attempt ${attempt} failed its checks:\n- ${problems.join("\n- ")}`);
      messages = [...messages, ...said, { role: "user", content: retry(problems) }];
    } catch (error) {
      if (signal?.aborted) throw new ExpertError("Stopped.");
      // No usable answer: it didn't fit the schema, the steps ran out, or the model skipped the tool
      // call that `toolChoice: "required"` asks for. Start afresh.
      const unusable = [NoObjectGeneratedError, NoOutputGeneratedError, ToolChoiceViolationError].some((type) =>
        type.isInstance(error),
      );
      if (!unusable) {
        const problem = geminiProblem(error);
        if (!problem) console.error("[expert] Gemini failed:", error);
        throw new ExpertError(problem ?? "Gemini could not be reached. Try again in a few minutes.");
      }
      console.warn(`[expert] attempt ${attempt} gave no usable answer:`, error);
      messages = start;
    }
    if (attempt < MAX_ATTEMPTS)
      writer.write({
        type: "data-notice",
        id: "notice",
        data: { text: "Part of the answer did not match your data. Asking again" },
      });
  }
  throw new ExpertError(failed());
}

/**
 * `streamText` never throws: it has already returned when something goes wrong. The real error goes
 * to `onError`, and the promises reject with a vague "no output generated". This keeps the real one.
 */
export function rememberFirstError() {
  let first: unknown;
  return {
    onError: ({ error }: { error: unknown }) => {
      first ??= error;
    },
    async unwrap<T>(work: () => Promise<T>): Promise<T> {
      try {
        return await work();
      } catch (error) {
        throw first ?? error;
      }
    },
  };
}
