import { readFileSync } from "node:fs";
import { MockLanguageModelV4 } from "ai/test";
import type { ColumnMapping } from "@/importers/mapColumns";

export const fixtureBytes = new Uint8Array(readFileSync("tests/fixtures/holdings.csv"));

/** The right answer for tests/fixtures/holdings.csv. */
export const goodMapping: ColumnMapping = {
  fundName: "Instrument",
  quantity: "Qty.",
  averageCost: "Avg. cost",
  lastPrice: "LTP",
  currentValue: "Cur. val",
  investedValue: "Invested",
  isin: null,
};

/** A pretend Gemini that always replies with this value as JSON. */
export function modelReturning(value: unknown) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(value) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    }),
  });
}

/** A pretend Gemini that is down. */
export function modelFailing(error: Error = new Error("offline")) {
  return new MockLanguageModelV4({
    doGenerate: async () => {
      throw error;
    },
  });
}
