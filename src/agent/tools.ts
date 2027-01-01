/**
 * The tools the expert can use.
 *
 * WHAT A TOOL IS
 * A tool is a function that the model can ask us to run. The model never runs anything itself. It
 * replies "call getMetrics with these funds", the SDK runs our `execute` function, and what that
 * returns goes back to the model in the next request.
 *
 * A tool has three parts:
 *   - `description` tells the model what it is for. The model picks tools by reading these, so a vague
 *     one leads to wrong picks.
 *   - `inputSchema` is a zod schema for the arguments. The SDK checks the model's arguments against
 *     it before our code runs, and types them for us.
 *   - `execute` does the work, on our server. It can be async.
 *
 * WHY TOOLS, AND NOT ONE BIG PROMPT
 * For a full review the model ends up reading nearly everything. But for "is my gold fund expensive?"
 * it only fetches what it needs, and a new ability is one more entry here, with no prompt to rewrite.
 *
 * WHAT YOU SEE OF THEM
 * The same results also go to the browser, where src/app/expert/Lookups.tsx has a component for each.
 * TypeScript derives the component's props from what `execute` returns (messages.ts).
 *
 * PRIVACY
 * Whatever a tool returns is sent to Google. These only see FundFacts, which has no rupee amounts, no
 * units and nothing about who you are. Keep it that way when you add one.
 */
import { tool } from "ai";
import { z } from "zod";
import type { Review } from "@/db/reviews";
import type { Figure, FundFacts } from "@/services/fundFacts";
import { possibleVerdicts, standing } from "./judge";

const schemeCodes = z.array(z.string()).describe("schemeCodes from listFunds. Ask for all the funds you need at once");

/**
 * Builds the tools around one set of facts. The functions below remember `facts` (a closure), so the
 * model has no say in where the data comes from. It can only ask for parts of it.
 */
export function createTools(facts: FundFacts[], lastReview: Review | null = null) {
  /** Runs `read` for the funds asked for. A wrong code gets an explanation the model can act on. */
  const forFunds = <T extends object>(codes: string[], read: (fund: FundFacts) => T) =>
    codes.map((code) => {
      const fund = facts.find((f) => f.schemeCode === code);
      return fund
        ? { schemeCode: code, name: fund.name, ...read(fund) }
        : { schemeCode: code, error: "No such fund. Use listFunds." };
    });

  return {
    listFunds: tool({
      description:
        "Lists every fund the user holds: schemeCode, name, type, years of price history, share of the portfolio in percent, the verdicts its figures allow, and notes. Call this first.",
      inputSchema: z.object({}), // no arguments
      execute: async () =>
        facts.map(({ schemeCode, name, type, measures, notes }, i) => ({
          schemeCode,
          name,
          type,
          possibleVerdicts: possibleVerdicts(facts[i]),
          history: measures.history.value,
          share: measures.share.value,
          notes,
        })),
    }),

    getMetrics: tool({
      description:
        "A fund's own figures: yearly return over 1, 3 and 5 years, yearly cost, volatility and largest fall over 3 years, all in percent, with their dates. null means there is not enough data.",
      inputSchema: z.object({ schemeCodes }),
      execute: async ({ schemeCodes }) =>
        forFunds(schemeCodes, ({ measures: { year1, year3, year5, cost, volatility, largestFall } }) => ({
          year1: year1.value,
          year3: year3.value,
          year5: year5.value,
          returnsUpTo: year1.asOf ?? year3.asOf,
          cost: cost.value,
          costAsOf: cost.asOf,
          volatility: volatility.value,
          largestFall: largestFall.value,
        })),
    }),

    compareWithSimilar: tool({
      description:
        "Compares funds with the middle value of similar funds, and with a low-cost index fund where one fits. Returns and cost only. null means there is nothing to compare with.",
      inputSchema: z.object({ schemeCodes }),
      execute: async ({ schemeCodes }) =>
        forFunds(schemeCodes, ({ similarFunds, indexFund, measures: { year1, year3, year5, cost } }) => ({
          similarFunds,
          indexFund,
          year1: compared("year1", year1),
          year3: compared("year3", year3),
          year5: compared("year5", year5),
          cost: compared("cost", cost),
        })),
    }),

    getOverlap: tool({
      description:
        "How much of a fund is invested in the same stocks as the user's other funds, in percent, highest first. 50 or more is high. Empty for debt and gold funds, or when a stock list is missing.",
      inputSchema: z.object({ schemeCodes }),
      execute: async ({ schemeCodes }) =>
        // The top few are enough for a verdict, and every extra number costs tokens.
        forFunds(schemeCodes, ({ overlaps }) => ({
          overlaps: overlaps.filter((other, i) => i < 4 || other.percent >= 50),
        })),
    }),

    getDataFreshness: tool({
      description: "The dates the prices, costs and stock lists are from, and which funds miss some of them.",
      inputSchema: z.object({}),
      execute: async () =>
        facts.map(({ schemeCode, name, measures, overlaps }) => ({
          schemeCode,
          name,
          prices: measures.year1.asOf,
          cost: measures.cost.asOf,
          stockList: overlaps[0]?.asOf ?? "none, or nothing to compare",
        })),
    }),

    getLastReview: tool({
      description:
        "The verdicts of the last review the user saw, with the reasons and the date. Use it when the user asks about a verdict.",
      inputSchema: z.object({}),
      execute: async () =>
        lastReview
          ? {
              reviewedAt: lastReview.reviewedAt.toISOString().slice(0, 10),
              verdicts: lastReview.verdicts.map(({ schemeCode, name, verdict, summary, reasons, wouldChange }) => ({
                schemeCode,
                name,
                verdict,
                summary,
                reasons,
                wouldChange,
              })),
            }
          : { message: "The funds have not been reviewed yet." },
    }),
  };
}

/** Models are weak at comparing decimals: this one called 11.92 lower than 11.80. So the tool compares. */
const compared = (metric: Parameters<typeof standing>[0], { value, similar, indexFund }: Figure) => ({
  fund: value,
  similar,
  indexFund,
  againstSimilar: value === null || similar === null ? null : standing(metric, value, similar),
  againstIndexFund: value === null || indexFund === null ? null : standing(metric, value, indexFund),
});
