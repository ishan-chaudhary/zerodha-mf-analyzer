import type { InferUITools, UIMessage } from "ai";
import type { SavedVerdict } from "@/db/reviews";
import type { CheckedQuote } from "./quotes";
import type { createTools } from "./tools";

export type ExpertAnswer = {
  answer: string;
  /** The model's own words. */ note: string | null;
  quotes: (CheckedQuote & { schemeCode: string; name: string })[];
};

/**
 * What travels from the expert to the browser.
 *
 * TWO KINDS OF MESSAGE
 * The SDK keeps two message types apart:
 *   - `ModelMessage` is what a model reads: roles, text and tool results. expert.ts uses it.
 *   - `UIMessage` is what a screen shows. It has a list of `parts`, and grows while parts stream in.
 *
 * A part is text, a tool call or your own data. `UIMessage` takes three type arguments: metadata
 * (`never`, we have none), your data parts, and the tools. With those filled in, TypeScript knows
 * that a "tool-getOverlap" part has overlaps in its `output`, and a "data-verdict" part a verdict in
 * its `data`. This file has only types, so the browser can import it without pulling in server code.
 */
export type ExpertMessage = UIMessage<
  never,
  {
    /** One verdict that passed its checks. Arrives as part type "data-verdict". */
    verdict: SavedVerdict;
    /** The checked answer to a question: "data-answer". */
    answer: ExpertAnswer;
    /** What is going on, when that isn't clear from the tools: "data-notice". */
    notice: { text: string };
  },
  InferUITools<ReturnType<typeof createTools>>
>;

/** A tool call as the screen sees it, whichever tool it is. */
export type LookupPart = Extract<ExpertMessage["parts"][number], { type: `tool-${string}` }>;
