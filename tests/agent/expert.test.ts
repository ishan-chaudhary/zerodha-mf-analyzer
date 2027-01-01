import { APICallError, createUIMessageStream, simulateReadableStream, type InferUIMessageChunk, type UIMessageStreamWriter } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { askExpert, reviewFunds } from "@/agent/expert";
import type { ExpertMessage } from "@/agent/messages";
import { facts } from "./facts";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
type Step = { tool: string; input?: object } | { reply: unknown };

/** A pretend Gemini that streams a script: tool calls and final replies, in order, text in small pieces. */
function modelDoing(...steps: Step[]) {
  let i = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const step = steps[i++];
      if (!step) throw new Error("the script has ended");
      if ("tool" in step) {
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: "tool-call" as const, toolCallId: `call-${i}`, toolName: step.tool, input: JSON.stringify(step.input ?? {}) },
              { type: "finish" as const, finishReason: { unified: "tool-calls" as const, raw: undefined }, usage },
            ],
          }),
        };
      }
      const pieces = JSON.stringify(step.reply).match(/[^]{1,40}/g) ?? [];
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            ...pieces.map((delta) => ({ type: "text-delta" as const, id: "t", delta })),
            { type: "text-end" as const, id: "t" },
            { type: "finish" as const, finishReason: { unified: "stop" as const, raw: undefined }, usage },
          ],
        }),
      };
    },
  });
}

const modelFailing = (error: Error = new Error("offline")) =>
  new MockLanguageModelV4({ doStream: async () => { throw error; } });

/** Runs `work` with a real stream and returns its result with everything the browser would receive. */
async function watch<T>(work: (writer: UIMessageStreamWriter<ExpertMessage>) => Promise<T>) {
  let done!: Promise<T>;
  const stream = createUIMessageStream<ExpertMessage>({ execute: async ({ writer }) => { done = work(writer); await done.catch(() => {}); } });
  const chunks = await Array.fromAsync(stream as unknown as AsyncIterable<InferUIMessageChunk<ExpertMessage>>);
  return { chunks, result: await done };
}
const reviewed = async (llm: MockLanguageModelV4) => (await watch((writer) => reviewFunds(funds, writer, { llm }))).result;
const asked = async (question: string, llm: MockLanguageModelV4) =>
  (await watch((writer) => askExpert(question, funds, null, writer, { llm }))).result;

const LIST: Step = { tool: "listFunds" };
const funds = [facts("1"), facts("2")];
type Pick = { schemeCode: string; verdict: string; reasons: object[] };
const good = (schemeCode: string, verdict = "keep"): Pick => ({
  schemeCode, verdict, reasons: [{ metric: "year3", comparedWith: "similar funds", otherFund: null }],
});
const sent = (llm: MockLanguageModelV4, call = -1) => JSON.stringify(llm.doStreamCalls.at(call)?.prompt);

test("looks facts up with tools, then returns a checked verdict per fund, in your order", async () => {
  const llm = modelDoing({ tool: "listFunds" }, { tool: "getMetrics", input: { schemeCodes: ["1"] } }, { reply: { elements: [good("2"), good("1")] } });
  const verdicts = await reviewed(llm);
  expect(verdicts.map((v) => v.schemeCode)).toEqual(["1", "2"]);
  expect(verdicts[0]).toMatchObject({ name: funds[0].name, verdict: "keep", facts: funds[0] });
  expect(verdicts[0].reasons[0]).toMatchObject({ value: 15.53, asOf: "2026-12-30" });
  expect(sent(llm)).toContain("15.53"); // the tool result went back to the model
  expect(llm.doStreamCalls[0].toolChoice).toEqual({ type: "required" });
});

test("asks once more about the funds that failed a check, and keeps the others", async () => {
  const llm = modelDoing(LIST, { reply: { elements: [good("1"), good("2", "review")] } }, { reply: { elements: [good("2")] } });
  expect(await reviewed(llm)).toHaveLength(2);
  expect(sent(llm)).toContain("can't be review");
  expect(llm.doStreamCalls).toHaveLength(3);
});

test("a fund left out counts as failed", async () => {
  const llm = modelDoing(LIST, { reply: { elements: [good("1")] } }, { reply: { elements: [good("2")] } });
  expect(await reviewed(llm)).toHaveLength(2);
  expect(sent(llm)).toContain("no verdict");
});

test("corrects twice, with the whole conversation so far, and saves what passed", async () => {
  const llm = modelDoing(LIST, { reply: { elements: [good("1"), good("2", "review")] } }, { reply: { elements: [good("2", "not enough data")] } }, { reply: { elements: [good("2")] } });
  expect(await reviewed(llm)).toHaveLength(2);
  expect(sent(llm)).toContain("can't be review");
  expect(sent(llm)).toContain("can't be not enough data");
});

test("gives up after the third wrong answer, without showing it", async () => {
  const wrong = { reply: { elements: [good("2", "not enough data")] } };
  await expect(reviewed(modelDoing(LIST, { reply: { elements: [good("1"), good("2", "review")] } }, wrong, wrong))).rejects.toThrow(/did not match.*Fund 2/);
});

test("a reply that isn't a verdict also gets a second try", async () => {
  const llm = modelDoing(LIST, { reply: "sorry" }, LIST, { reply: { elements: [good("1"), good("2")] } });
  expect(await reviewed(llm)).toHaveLength(2);
});

test("an answer from memory, without looking anything up, also gets a second try", async () => {
  const llm = modelDoing({ reply: { elements: [] } }, LIST, { reply: { elements: [good("1"), good("2")] } });
  expect(await reviewed(llm)).toHaveLength(2);
});

test("explains when Gemini is over its limit, down, or refuses the key", async () => {
  const status = (statusCode: number) =>
    modelFailing(new APICallError({ message: "no", url: "", requestBodyValues: {}, statusCode, isRetryable: false }));
  await expect(reviewed(status(429))).rejects.toThrow("limit");
  await expect(reviewed(status(400))).rejects.toThrow("GOOGLE_GENERATIVE_AI_API_KEY");
  await expect(reviewed(modelFailing())).rejects.toThrow("could not be reached");
});

const point = (changes = {}) => ({ kind: "figure", metric: "cost", schemeCodes: ["1"], comparedWith: "similar funds", ...changes });
const wrong = { reply: { points: [point({ schemeCodes: ["9"] })], note: "" } };
const right = { reply: { points: [point()], note: "" } };

test("answers a question in sentences written by code", async () => {
  const { answer, quotes } = await asked("What does fund 1 cost?", modelDoing({ tool: "getLastReview" }, right));
  expect(answer).toContain("costs 0.70% a year, cheaper than similar funds (0.90%).");
  expect(quotes).toMatchObject([{ value: 0.7, name: funds[0].name }]);
});

test("an answer about a fund that doesn't exist is corrected twice, then refused", async () => {
  await expect(asked("Cost?", modelDoing(LIST, wrong, wrong, wrong))).rejects.toThrow("did not match");
});

test.each(["My PAN is ABCDE1234F", "client AB1234", "me@example.com", "I have ₹5,00,000 in it", "Add 2 lakh?", "Rs. 5000 more?",
  "I have 5,00,000 in it", "I invested 50,000 last year", "I put in 50k a month", "I have 5L in it", "My sip is 25000", "call 98765 43210"])(
  "never sends personal details or amounts: %s",
  async (question) => {
    const llm = modelDoing();
    await expect(asked(question, llm)).rejects.toThrow("Nothing was sent");
    expect(llm.doStreamCalls).toHaveLength(0);
  },
);

test("streams each verdict once it has passed, and never a wrong one or the model's raw text", async () => {
  const llm = modelDoing(LIST, { reply: { elements: [good("1"), good("2", "review")] } }, { reply: { elements: [good("2")] } });
  const { chunks } = await watch((writer) => reviewFunds(funds, writer, { llm }));
  const verdicts = chunks.filter((chunk) => chunk.type === "data-verdict");
  expect(verdicts.map((chunk) => chunk.data.schemeCode)).toEqual(["1", "2"]);
  const types = chunks.map((chunk) => chunk.type as string);
  expect(types.indexOf("tool-output-available")).toBeLessThan(types.indexOf("data-verdict"));
  expect(types.indexOf("data-verdict")).toBeLessThan(types.indexOf("data-notice")); // the first card didn't wait for the retry
  expect(types.filter((type) => type.startsWith("text") || type === "error")).toEqual([]);
});

test("streams tool results while it works, and the answer only once it is checked", async () => {
  const llm = modelDoing({ tool: "getMetrics", input: { schemeCodes: ["1"] } }, wrong, right);
  const { chunks } = await watch((writer) => askExpert("Cost?", funds, null, writer, { llm }));
  expect(chunks.find((chunk) => chunk.type === "tool-output-available")).toMatchObject({ output: [{ schemeCode: "1", cost: 0.7 }] });
  expect(chunks.filter((chunk) => chunk.type === "data-answer")).toHaveLength(1);
});

test("stops for good when the user stops it", async () => {
  const stop = new AbortController();
  const llm = new MockLanguageModelV4({ doStream: async () => { stop.abort(); throw stop.signal.reason; } });
  await expect(watch((writer) => askExpert("Cost?", funds, null, writer, { llm, signal: stop.signal }))).rejects.toThrow("Stopped");
  expect(llm.doStreamCalls).toHaveLength(1);
});

test.each(["How did my funds do since 2024?", "Compare it with the Nifty 500", "Is a 5 year return of 12% good?", "Is Nifty Midcap 150 in it?"])("lets an ordinary question through: %s", async (question) => {
  expect((await asked(question, modelDoing(LIST, right))).answer).toContain("costs");
});

test("a tool call with bad arguments doesn't carry the model's text to the browser", async () => {
  const llm = modelDoing({ tool: "getMetrics", input: { schemeCodes: "RAW MODEL TEXT" } }, right);
  const { chunks } = await watch((writer) => askExpert("Cost?", funds, null, writer, { llm }));
  expect(JSON.stringify(chunks)).not.toContain("RAW MODEL TEXT");
});
