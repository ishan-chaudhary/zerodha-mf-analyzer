/**
 * The fund expert: an AI agent that reviews your funds and answers questions about them.
 *
 * WHAT MAKES IT AN AGENT
 * src/importers/mapColumns.ts sends one request and gets one answer. An agent works in a loop:
 *
 *   1. We send the instructions, the task and the list of tools.
 *   2. The model replies with either tool calls or its final answer.
 *   3. For tool calls, the SDK runs them, adds the results to the conversation and goes back to 1.
 *
 * So the model decides what to look up and when it knows enough. Each round is called a "step".
 * `streamText` does the looping: give it `tools` and say when to stop.
 *
 * WHY STREAMING
 * `generateText` (mapColumns.ts) is silent until everything is done. `streamText` starts at once and
 * hands you the pieces as they come. A review takes 10 seconds or more, so you see each lookup and
 * each verdict as soon as it is ready:
 *
 *   Gemini -> streamText -> our checks -> UI message stream -> useChat in the browser -> components
 *
 * Showing tool results and data as components, not as text, is what the SDK calls "generative UI".
 * The model picks the tools, and each tool has a component: src/app/expert/Lookups.tsx.
 *
 * HOW THIS ONE IS KEPT HONEST
 *   - The numbers come from tools (tools.ts), which read figures our own code worked out.
 *   - The model hands in choices, not sentences: a verdict, or "the highest cost of these funds".
 *     Code looks up the figures and writes the text (verdict.ts, answer.ts).
 *   - A choice that doesn't fit the figures goes back with an explanation, at most twice. Still
 *     wrong, and you get an error message, never the wrong answer (corrections.ts).
 *   - Tool results can be shown at once: they come from our data, not from the model.
 */
import "server-only";
import { isStepCount, Output, streamText, toUIMessageStream } from "ai";
import type { LanguageModel, ModelMessage, UIMessageChunk, UIMessageStreamWriter } from "ai";
import type { Review, SavedVerdict } from "@/db/reviews";
import type { FundFacts } from "@/services/fundFacts";
import { answerFrom } from "./answer";
import { answerSchema, verdictSchema } from "./choices";
import { rememberFirstError, withCorrections } from "./corrections";
import { ExpertError } from "./expertError";
import type { ExpertAnswer, ExpertMessage } from "./messages";
import { model } from "./model";
import { isPrivate } from "./privacy";
import { ASK_RULES, REVIEW_RULES } from "./rules";
import { createTools } from "./tools";
import { verdictFrom } from "./verdict";

// One review of 13 funds takes about 5 steps. The limit stops a confused model from looping forever,
// which would eat the free quota. Writing the final answer counts as a step too.
const MAX_STEPS = 10;
const TIMEOUT = { totalMs: 120_000 };

type Writer = UIMessageStreamWriter<ExpertMessage>;
/** `signal` stops the work when the user does. Tests pass a pretend model as `llm`, as in mapColumns.ts. */
type Options = { signal?: AbortSignal; llm?: LanguageModel };

/**
 * Settings that both jobs share. `streamText` takes them next to the model and the messages.
 *
 * - `stopWhen` ends the loop. Without it, `streamText` stops after one step, so the model would call
 *   a tool and never get to answer.
 * - `prepareStep` runs before every step and can change its settings. Here it forces a tool call in
 *   the first step (`toolChoice: "required"`), so the model can't answer from memory. After that it
 *   returns nothing, which leaves the default: the model chooses.
 * - `temperature: 0` asks for the most likely words instead of varied ones. You want the same funds
 *   to get the same verdicts tomorrow.
 */
const SHARED = {
  stopWhen: isStepCount(MAX_STEPS),
  prepareStep: ({ stepNumber, messages }: { stepNumber: number; messages: ModelMessage[] }) =>
    stepNumber === 0 && messages.length === 1 ? { toolChoice: "required" as const } : undefined,
  temperature: 0,
  timeout: TIMEOUT,
};

/**
 * Reviews all funds. Each verdict goes to `writer` as soon as it has passed its checks. Returns one
 * per fund, or throws an ExpertError.
 */
export async function reviewFunds(
  facts: FundFacts[],
  writer: Writer,
  { signal, llm = model }: Options = {},
): Promise<SavedVerdict[]> {
  const tools = createTools(facts);
  const passed = new Map<string, SavedVerdict>();
  const left = () => facts.filter((fund) => !passed.has(fund.schemeCode));

  await withCorrections({
    prompt: "Review all my funds.",
    signal,
    writer,
    run: async (messages) => {
      const wrong = new Map<string, string[]>();
      const errors = rememberFirstError();

      // This returns straight away, without `await`. The work goes on in the background, and `result`
      // has several views of it: `stream`, `elementStream`, and promises such as `output`.
      const result = streamText({
        ...SHARED,
        model: llm,
        instructions: REVIEW_RULES,
        messages,
        tools,
        // Leaves out getLastReview, so that old verdicts don't influence new ones.
        activeTools: ["listFunds", "getMetrics", "compareWithSimilar", "getOverlap", "getDataFreshness"],
        // `output` gives the final answer a shape, as in mapColumns.ts. The model can still call tools
        // before it. `Output.array` is for lists: it makes `elementStream` below possible.
        output: Output.array({ element: verdictSchema }),
        abortSignal: signal,
        onError: errors.onError,
      });
      writer.merge(lookupsOnly(toUIMessageStream({ stream: result.stream, tools })));

      return errors.unwrap(async () => {
        // The model writes one long JSON list. `elementStream` gives you each item the moment its
        // closing bracket arrives, already checked against the schema. So the first verdict is on
        // screen while the model is still writing the last.
        for await (const pick of result.elementStream) {
          const fund = left().find((f) => f.schemeCode === pick.schemeCode);
          if (!fund) continue;
          const { verdict, problems } = verdictFrom(pick, fund);
          wrong.set(fund.schemeCode, problems);
          if (problems.length > 0) continue;
          const saved = { ...verdict, name: fund.name, facts: fund };
          passed.set(fund.schemeCode, saved);
          // Your own data in the stream: the type is "data-" plus a name from ExpertMessage. A second
          // part with the same `id` would replace the first instead of adding one.
          writer.write({ type: "data-verdict", id: fund.schemeCode, data: saved });
        }
        await result.output; // rejects if the list as a whole was broken off or no list at all
        const problems = left().flatMap(
          (fund) => wrong.get(fund.schemeCode) ?? [`${fund.name} (${fund.schemeCode}) has no verdict.`],
        );
        return { problems, said: await result.responseMessages };
      });
    },
    retry: (problems) =>
      `Some verdicts failed a check:\n- ${problems.join("\n- ")}\nCorrect them, using the tools if needed. Return only the verdicts of the funds named here.`,
    failed: () => {
      const names = left().map((fund) => fund.name);
      return `The expert's answer did not match your data, three times in a row, so this review is not saved. It went wrong on ${names.join(", ")}. Try again.`;
    },
  });
  return facts.map((fund) => passed.get(fund.schemeCode)!);
}
/**
 * Answers one question. What the tools find goes to `writer` right away, the answer once it is
 * checked. Each question stands alone: the expert doesn't see earlier ones.
 */
export async function askExpert(
  question: string,
  facts: FundFacts[],
  lastReview: Review | null,
  writer: Writer,
  { signal, llm = model }: Options = {},
): Promise<ExpertAnswer> {
  if (isPrivate(question)) {
    throw new ExpertError(
      "Your question seems to include an amount of money or personal details. Nothing was sent to Gemini. Ask again without them.",
    );
  }
  const tools = createTools(facts, lastReview);
  let answer: ExpertAnswer | null = null;

  await withCorrections({
    prompt: question,
    signal,
    writer,
    run: async (messages) => {
      const errors = rememberFirstError();
      const result = streamText({
        ...SHARED,
        model: llm,
        instructions: ASK_RULES,
        messages,
        tools,
        output: Output.object({ schema: answerSchema }),
        abortSignal: signal,
        onError: errors.onError,
      });
      writer.merge(lookupsOnly(toUIMessageStream({ stream: result.stream, tools })));

      return errors.unwrap(async () => {
        // There is also `partialOutputStream`, which gives the half-written answer over and over as it
        // grows. That suits long texts. Here the text is only written once the choices are in.
        const output = await result.output;
        const { problems, ...written } = answerFrom(output, facts, lastReview);
        if (problems.length === 0) {
          answer = written;
          writer.write({ type: "data-answer", id: "answer", data: answer });
        }
        return { problems, said: await result.responseMessages };
      });
    },
    retry: (problems) =>
      `Your answer failed a check:\n- ${problems.join("\n- ")}\nAnswer the question again, with this corrected.`,
    failed: () =>
      "The expert's answer did not match your data, three times in a row, so it is not shown. Try asking in another way.",
  });
  return answer!;
}

/**
 * Lets only the tool calls and their results through to the browser.
 *
 * `toUIMessageStream` turns everything the model does into chunks for the screen. That includes its
 * text, which here is unchecked JSON, and errors, which `withCorrections` deals with. A TransformStream
 * is a standard web API: chunks go in, and only what you `enqueue` comes out.
 */
function lookupsOnly(stream: ReadableStream<UIMessageChunk>) {
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, never>({
      transform(chunk, controller) {
        // The arguments are the model's own words too, and the screen has no use for them.
        if (chunk.type === "tool-input-available") controller.enqueue({ ...chunk, input: {} } as never);
        if (chunk.type === "tool-output-available") controller.enqueue(chunk as never);
      },
    }),
  );
}
