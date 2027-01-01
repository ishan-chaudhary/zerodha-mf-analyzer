import { answerFrom } from "@/agent/answer";
import type { Point } from "@/agent/choices";
import { possibleVerdicts, standing } from "@/agent/judge";
import { verdictFrom } from "@/agent/verdict";
import { facts } from "./facts";

const overlapWith = (schemeCode: string, percent: number, name = `Alpha Nifty 250 Fund ${schemeCode}`) => ({ schemeCode, name, percent, asOf: "2026-11-30" });
const pick = (verdict: "keep" | "watch" | "review" | "not enough data", ...metrics: ("year1" | "year3" | "cost" | "volatility")[]) => ({
  schemeCode: "1", verdict, reasons: metrics.map((metric) => ({ metric, comparedWith: "similar funds" as const, otherFund: null })),
});

test.each([
  ["year3", 15, 14.5, "ahead"], ["year3", 14.05, 14.07, "about the same"], ["year5", 14, 14.5, "behind"],
  ["cost", 0.7, 0.9, "cheaper"], ["cost", 1.18, 1.09, "about the same"], ["cost", 0.35, 0.25, "dearer"],
] as const)("%s of %d against %d is %s", (metric, value, other, expected) => {
  expect(standing(metric, value, other)).toBe(expected);
});

test("which verdicts fit the facts", () => {
  expect(possibleVerdicts(facts("1"))).toEqual(["keep", "watch"]);
  expect(possibleVerdicts(facts("1", { year3: [12, 14], year5: [13, 16] }))).toEqual(["watch", "review"]);
  expect(possibleVerdicts(facts("1", { year3: [12, 14] }))).toEqual(["keep", "watch"]); // behind over 3 years only
  expect(possibleVerdicts(facts("1", { cost: [1.2, 0.9] }))).toEqual(["keep", "watch", "review"]);
  expect(possibleVerdicts(facts("1", {}, { overlaps: [overlapWith("2", 50)] }))).toEqual(["watch", "review"]);
  expect(possibleVerdicts(facts("1", { year3: [null], year5: [null] }))).toEqual(["watch", "not enough data"]);
  expect(possibleVerdicts(facts("1", { year3: [15] }))).toContain("not enough data");
});

test("an index fund a hair under similar funds can still be kept", () => {
  expect(possibleVerdicts(facts("1", { year3: [14.05, 14.07], year5: [16.01, 16.03] }))).toEqual(["keep", "watch"]);
});

test("fills in the figures and writes the summary itself", () => {
  const { verdict, problems } = verdictFrom(pick("keep", "year3"), facts("1"));
  expect(problems).toEqual([]);
  expect(verdict.reasons.map((reason) => reason.metric)).toEqual(["year3", "year5", "cost"]); // all that the summary mentions
  expect(verdict.reasons[0]).toEqual({ metric: "year3", value: 15.53, comparedWith: "similar funds", comparedValue: 14.1, otherFund: null, otherName: null, asOf: "2026-12-30" });
  expect(verdict.summary).toBe("Ahead of similar funds over 3 and 5 years. Cheaper than similar funds.");
});

test("a weak point is always in the summary and the reasons, whatever the model picked", () => {
  const { verdict } = verdictFrom(pick("keep", "year3"), facts("1", { year5: [13, 16], cost: [1.2, 0.9] }));
  expect(verdict.summary).toBe("Ahead of similar funds over 3 years, behind over 5 years. Dearer than similar funds.");
  expect(verdict.reasons.map((reason) => reason.metric)).toEqual(["year3", "year5", "cost"]);
});

test("the summary uses the index fund when there are no similar funds, and says when there is nothing", () => {
  const summary = (changes: object) => verdictFrom(pick("watch", "year3"), facts("1", changes)).verdict.summary;
  expect(summary({ year3: [10, null, 13], year5: [17.2, null, 15.5], cost: [0.7] })).toBe("Ahead of its index fund over 5 years, behind over 3 years.");
  expect(summary({ year3: [8.55], year5: [null], cost: [0.35, 0.32] })).toBe("Too few similar funds with a 3 year return to compare it with. Costs about the same as similar funds.");
  expect(summary({ year3: [null], year5: [null], history: [1.8], cost: [null] })).toBe("Too new to judge: 1.8 years of prices.");
  expect(summary({ year3: [null], year5: [null], history: [10.9], cost: [null] })).toBe("No 3 year return to judge it on.");
});

test("a high overlap is named in the summary", () => {
  const { verdict } = verdictFrom(pick("review"), facts("1", {}, { overlaps: [overlapWith("2", 62)] }));
  expect(verdict.summary).toContain("62% the same as Alpha Nifty 250 Fund 2.");
  expect(verdict.reasons).toContainEqual(expect.objectContaining({ metric: "overlap", value: 62, otherFund: "2" }));
});

test("refuses a verdict that doesn't fit, and says which ones do", () => {
  const { problems } = verdictFrom(pick("review", "year3"), facts("1"));
  expect(problems.join()).toMatch(/Alpha Nifty 250 Fund 1.*review.*keep or watch/);
});

test("leaves out a picked figure that doesn't exist", () => {
  const { verdict, problems } = verdictFrom(pick("keep", "volatility", "year1"), facts("1", { volatility: [null] }));
  expect(problems).toEqual([]);
  expect(verdict.reasons.map((reason) => reason.metric)).toEqual(["year3", "year5", "cost", "year1"]);
});

const funds = [
  facts("1", {}, { name: "Alpha Fund", overlaps: [overlapWith("2", 36, "Beta Fund"), overlapWith("3", 39, "Gamma Fund")] }),
  facts("2", { cost: [1.2, 0.9], year3: [12, 14], year1: [-4.2, 5] }, { name: "Beta Fund" }),
  facts("3", { cost: [1.8, 0.9], year3: [null] }, { name: "Gamma Fund" }),
];
const point = (changes: Partial<Point>): Point => ({ kind: "figure", metric: "cost", schemeCodes: [], comparedWith: "similar funds", ...changes });
const say = (changes: Partial<Point>, note = "") => answerFrom({ points: [point(changes)], note }, funds, null);

test("code finds the highest and lowest, not the model", () => {
  expect(say({ kind: "highest" }).answer).toBe("Gamma costs the most of your 3 funds: 1.80% a year.");
  expect(say({ kind: "lowest" }).answer).toBe("Alpha costs the least of your 3 funds: 0.70% a year.");
  expect(say({ kind: "highest", metric: "year3" }).answer).toBe("Alpha has the highest 3 year return of the 2 funds with a figure: 15.53% a year.");
  expect(say({ kind: "highest", schemeCodes: ["1", "2"] }).answer).toBe("Of Alpha and Beta, Beta costs the most: 1.20% a year.");
});

test("finds the pair that overlaps most among the funds asked about", () => {
  expect(say({ kind: "highest", metric: "overlap" }).answer).toBe("Alpha and Gamma overlap the most of your funds: 39%. High is from 50%.");
  expect(say({ kind: "highest", metric: "overlap", schemeCodes: ["1", "2"] }).answer).toContain("36%");
});

test("lists the funds that are behind, and those without a figure", () => {
  expect(say({ kind: "behind", metric: "year3" }).answer).toBe("Behind similar funds over 3 years: Beta. No figure for Gamma.");
  expect(say({ kind: "ahead", metric: "cost" }).answer).toBe("Cheaper than similar funds: Alpha.");
  expect(say({ kind: "behind", metric: "year3", schemeCodes: ["1"] }).answer).toBe("Behind similar funds over 3 years: none of them.");
});

test("writes a sentence per figure, and keeps the sign", () => {
  expect(say({ schemeCodes: ["2"] }).answer).toBe("Beta costs 1.20% a year, dearer than similar funds (0.90%).");
  expect(say({ metric: "year1", schemeCodes: ["2"] }).answer).toBe("Beta returned -4.20% over 1 year, behind similar funds (5.00%).");
  expect(say({ metric: "year3", schemeCodes: ["3"] }).answer).toBe("There is no 3 year return for Gamma.");
  expect(say({ metric: "overlap", schemeCodes: ["1", "3"] }).answer).toBe("Alpha and Gamma overlap by 39%. High is from 50%.");
  expect(say({ schemeCodes: ["2"] }).quotes).toMatchObject([{ schemeCode: "2", value: 1.2, comparedValue: 0.9 }]);
});

test("a wrong schemeCode is a problem", () => {
  expect(say({ schemeCodes: ["9"] }).problems.join()).toContain("9");
});

test("repeats the last verdict", () => {
  const { verdict } = verdictFrom(pick("keep"), funds[0]);
  const review = { reviewedAt: new Date(), verdicts: [{ ...verdict, name: "Alpha Fund", facts: funds[0] }] };
  const points = [point({ kind: "verdict", schemeCodes: ["1"] })];
  expect(answerFrom({ points, note: "" }, funds, review).answer).toBe(`Alpha is marked keep. ${verdict.summary}`);
  expect(answerFrom({ points, note: "" }, funds, null).answer).toBe("Alpha has not been reviewed yet.");
});

test.each([
  "It costs 2.5%.", "Yes, it is more expensive.", "Alpha is doing well.", "It lagged badly.", "Similar funds beat it.", "Alpha is the cheapest one.",
  "You should sell it.", "It returned two percent.", "It has underperformed.",
])("drops a note that makes a claim: %s", (note) => {
  const { note: kept, problems } = say({}, note);
  expect(kept).toBeNull();
  expect(problems).toEqual([]);
});

test("keeps a harmless note, and wants another answer when nothing is left", () => {
  expect(say({}, "Tax saving funds lock in each purchase for 3 years.").note).toContain("lock in");
  expect(answerFrom({ points: [], note: "I can only help with your funds." }, funds, null).problems).toEqual([]);
  expect(answerFrom({ points: [], note: "Alpha is the best." }, funds, null).problems).toHaveLength(1);
});
