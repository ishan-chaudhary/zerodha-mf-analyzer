import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { Verdict } from "@/agent/checks";
import { askExpert, reviewFunds } from "@/agent/expert";
import { modelFailing } from "../helpers";
import { facts } from "./facts";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
type Step = { tool: string; input?: object } | { reply: unknown };

/** A pretend Gemini that works through a script: tool calls and final replies, in order. */
function modelDoing(...steps: Step[]) {
  let i = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const step = steps[i++];
      if (!step) throw new Error("the script has ended");
      if ("reply" in step) {
        return { content: [{ type: "text", text: JSON.stringify(step.reply) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      }
      return {
        content: [{ type: "tool-call", toolCallId: `call-${i}`, toolName: step.tool, input: JSON.stringify(step.input ?? {}) }],
        finishReason: { unified: "tool-calls", raw: undefined }, usage, warnings: [],
      };
    },
  });
}

const LIST: Step = { tool: "listFunds" };
const funds = [facts("1"), facts("2")];
const good = (schemeCode: string, value = 15.53): Verdict => ({
  schemeCode, verdict: "keep", summary: "Ahead of similar funds.", wouldChange: "Falling behind.",
  reasons: [{ metric: "year3", value, comparedWith: "similar funds", comparedValue: 14.1, otherFund: null }],
});
const sent = (llm: MockLanguageModelV4, call = -1) => JSON.stringify(llm.doGenerateCalls.at(call)?.prompt);

test("looks facts up with tools, then returns a checked verdict per fund, in your order", async () => {
  const llm = modelDoing({ tool: "listFunds" }, { tool: "getMetrics", input: { schemeCodes: ["1"] } }, { reply: { verdicts: [good("2"), good("1", 15.5)] } });
  const verdicts = await reviewFunds(funds, llm);
  expect(verdicts.map((v) => v.schemeCode)).toEqual(["1", "2"]);
  expect(verdicts[0]).toMatchObject({ name: funds[0].name, verdict: "keep", facts: funds[0], reasons: [{ value: 15.53, asOf: "2026-12-30" }] });
  expect(sent(llm)).toContain("15.53"); // the tool result went back to the model
  expect(llm.doGenerateCalls[0].toolChoice).toEqual({ type: "required" });
});

test("asks once more about the funds that failed a check, and keeps the others", async () => {
  const llm = modelDoing(LIST, { reply: { verdicts: [good("1"), good("2", 99)] } }, { reply: { verdicts: [good("2")] } });
  expect(await reviewFunds(funds, llm)).toHaveLength(2);
  expect(sent(llm)).toContain("year3 is not 99");
  expect(llm.doGenerateCalls).toHaveLength(3);
});

test("a fund left out counts as failed", async () => {
  const llm = modelDoing(LIST, { reply: { verdicts: [good("1")] } }, { reply: { verdicts: [good("2")] } });
  expect(await reviewFunds(funds, llm)).toHaveLength(2);
  expect(sent(llm)).toContain("no verdict");
});

test("gives up after the second wrong answer, without showing it", async () => {
  const llm = modelDoing(LIST, { reply: { verdicts: [good("1"), good("2", 99)] } }, { reply: { verdicts: [good("2", 98)] } });
  await expect(reviewFunds(funds, llm)).rejects.toThrow(/did not match.*Fund 2/);
});

test("a reply that isn't a verdict also gets a second try", async () => {
  const llm = modelDoing(LIST, { reply: "sorry" }, LIST, { reply: { verdicts: [good("1"), good("2")] } });
  expect(await reviewFunds(funds, llm)).toHaveLength(2);
});

test("an answer from memory, without looking anything up, also gets a second try", async () => {
  const llm = modelDoing({ reply: { verdicts: [] } }, LIST, { reply: { verdicts: [good("1"), good("2")] } });
  expect(await reviewFunds(funds, llm)).toHaveLength(2);
});

test("explains when Gemini is over its limit, down, or refuses the key", async () => {
  const status = (statusCode: number) =>
    modelFailing(new APICallError({ message: "no", url: "", requestBodyValues: {}, statusCode, isRetryable: false }));
  await expect(reviewFunds(funds, status(429))).rejects.toThrow("limit");
  await expect(reviewFunds(funds, status(400))).rejects.toThrow("GOOGLE_GENERATIVE_AI_API_KEY");
  await expect(reviewFunds(funds, modelFailing())).rejects.toThrow("could not be reached");
});

const quote = { schemeCode: "1", metric: "cost", value: 0.7, comparedWith: "similar funds", comparedValue: 0.9, otherFund: null };

test("answers a question with checked numbers", async () => {
  const llm = modelDoing({ tool: "getLastReview" }, { reply: { answer: "It costs 0.7% a year.", quotes: [quote] } });
  expect(await askExpert("What does fund 1 cost?", funds, null, llm)).toMatchObject({ answer: "It costs 0.7% a year.", quotes: [{ value: 0.7, name: funds[0].name }] });
});

test("an answer with wrong numbers is retried once, then refused", async () => {
  const wrong = { reply: { answer: "It costs 2.5% a year.", quotes: [] } };
  await expect(askExpert("Cost?", funds, null, modelDoing(LIST, wrong, wrong))).rejects.toThrow("did not match");
});

test.each(["My PAN is ABCDE1234F", "client AB1234", "me@example.com", "I have ₹5,00,000 in it", "Add 2 lakh?", "Rs. 5000 more?"])(
  "never sends personal details or amounts: %s",
  async (question) => {
    const llm = modelDoing();
    await expect(askExpert(question, funds, null, llm)).rejects.toThrow("Nothing was sent");
    expect(llm.doGenerateCalls).toHaveLength(0);
  },
);
