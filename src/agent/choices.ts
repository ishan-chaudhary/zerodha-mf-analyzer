import { z } from "zod";
import { MEASURES } from "@/services/fundFacts";

/**
 * What the model must hand in: its choices, as zod schemas.
 *
 * WHY THE MODEL DOESN'T WRITE THE SENTENCES
 * A language model writes what sounds likely. It copies "11.92 against 11.80" correctly and still
 * calls it lower, or names the second most expensive fund as the most expensive. Checking free text
 * for that doesn't work: there are too many ways to say the same thing.
 *
 * So the work is split. The model does what it is good at: understanding a question, and deciding
 * which figures matter. It hands in choices such as { kind: "highest", metric: "cost" }. Code looks
 * the figures up, compares them and writes the sentence (verdict.ts and answer.ts). This is a common way to use an LLM where
 * mistakes are costly: let it pick from things that are true, instead of stating things itself.
 *
 * Schemas are explained in src/importers/mapColumns.ts. The `.describe()` texts are part of the prompt.
 */
const METRICS = [...MEASURES, "overlap"] as const;
export type Metric = (typeof METRICS)[number];
const metricSchema = z
  .enum(METRICS)
  .describe(
    "year1, year3 and year5 are yearly returns. cost is the yearly cost. history is the years of prices. share is the part of the portfolio",
  );
const comparedWithSchema = z
  .enum(["similar funds", "index fund"])
  .describe("What to compare with. Use 'similar funds' unless the user asks about the index fund");

export const VERDICTS = ["keep", "watch", "review", "not enough data"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const verdictSchema = z.object({
  schemeCode: z.string(),
  verdict: z.enum(VERDICTS).describe("One of the fund's possibleVerdicts"),
  reasons: z
    .array(
      z.object({
        metric: metricSchema,
        comparedWith: comparedWithSchema,
        otherFund: z.string().nullable().describe("For overlap: the schemeCode of the other fund. Otherwise null"),
      }),
    )
    .describe("Up to three figures that led to the verdict. The app adds the values"),
});
export type VerdictPick = z.infer<typeof verdictSchema>;

const pointSchema = z.object({
  kind: z
    .enum(["figure", "highest", "lowest", "ahead", "behind", "verdict"])
    .describe(
      "figure: state the metric of each fund, or the overlap of exactly two funds. highest or lowest: which fund has it. ahead or behind: which funds do better or worse than similar funds (for cost: cheaper or dearer). verdict: the verdict of the last review and why",
    ),
  metric: metricSchema,
  schemeCodes: z.array(z.string()).describe("The funds this is about. Empty means all the user's funds"),
  comparedWith: comparedWithSchema,
});
export type Point = z.infer<typeof pointSchema>;

export const answerSchema = z.object({
  points: z
    .array(pointSchema)
    .describe(
      "What to tell the user, the most important first. One to four. Empty when the question isn't about their funds",
    ),
  note: z
    .string()
    .describe(
      "One short sentence to add, or an empty string. No numbers, no comparisons, no judgement and no advice: those come from points",
    ),
});
export type AnswerPick = z.infer<typeof answerSchema>;
