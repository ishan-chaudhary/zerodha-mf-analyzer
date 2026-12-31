import { checkAnswer, checkVerdict, type Verdict } from "@/agent/checks";
import { facts } from "./facts";

const verdict = (changes: Partial<Verdict> = {}): Verdict => ({
  schemeCode: "1", verdict: "keep", summary: "Ahead of similar funds over 3 and 5 years.",
  reasons: [{ metric: "year3", value: 15.5, comparedWith: "similar funds", comparedValue: 14.1, otherFund: null }],
  wouldChange: "Falling behind similar funds over 3 years.", ...changes,
});
const fund = facts("1");
const problems = (changes: Partial<Verdict>, f = fund) => checkVerdict(verdict(changes), f, [f, facts("2")]).problems.join(" ");
const reason = (changes: object) => ({ reasons: [{ ...verdict().reasons[0], ...changes }] });

test("accepts right numbers, and stores the exact ones with their dates", () => {
  const { problems, reasons } = checkVerdict(verdict(), fund, [fund]);
  expect(problems).toEqual([]);
  expect(reasons).toEqual([{ metric: "year3", value: 15.53, comparedWith: "similar funds", comparedValue: 14.1, otherFund: null, otherName: null, asOf: "2026-12-30" }]);
});

test("catches a number that isn't in the data", () => {
  expect(problems(reason({ value: 16.5 }))).toContain("16.5");
  expect(problems(reason({ comparedValue: 13 }))).toContain("13"); // that is the index fund's
  expect(problems(reason({ metric: "year5", value: 15.53 }))).toContain("year5"); // right number, wrong measure
  expect(problems(reason({ value: -15.53 }))).not.toBe("");
});

test("a fall may be written without its minus sign", () => {
  expect(problems(reason({ metric: "largestFall", value: 19.6, comparedWith: "nothing", comparedValue: null }))).toBe("");
});

test("catches made-up numbers in the text, but not names, years and dates", () => {
  expect(problems({ summary: "It returned 22% a year." })).toContain("22");
  expect(problems({ summary: "Alpha Nifty 250 Fund 1 returned 15.5% over 3 years to 30 Dec 2026, ahead of the Nifty 500 fund's 13%. High overlap starts at 50%." })).toBe("");
});

test("checks overlap against the right other fund", () => {
  const f = facts("1", {}, { overlaps: [{ schemeCode: "2", name: "Two", percent: 58, asOf: "2026-11-30" }] });
  const overlapping = (otherFund: string | null, value = 58) =>
    problems({ verdict: "review", ...reason({ metric: "overlap", value, comparedWith: "nothing", comparedValue: null, otherFund }) }, f);
  expect(overlapping("2")).toBe("");
  expect(overlapping("3")).not.toBe("");
  expect(overlapping(null)).not.toBe("");
  expect(overlapping("2", 48)).toContain("48");
});

test("one weak year is never a review", () => {
  expect(problems({ verdict: "review" }, facts("1", { year1: [-20, 5] }))).toContain("review");
});

test("a review needs a lasting reason", () => {
  for (const changes of [{ year3: [15.53, 17], year5: [17.2, 18] }, { cost: [1.2, 0.9] }, { year3: [15.53, 14.1, 16], year5: [17.2, 16, 18] }])
    expect(problems({ verdict: "review", reasons: [] , summary: "" }, facts("1", changes))).not.toContain("can't be review");
  expect(problems({ verdict: "review" }, facts("1", { year3: [15.53, 17] }))).toContain("can't be review"); // ahead over 5 years
  expect(problems({ verdict: "review" }, facts("1", { cost: [0.95, 0.9] }))).toContain("can't be review"); // hardly dearer
});

test("behind over both 3 and 5 years, or a high overlap, can't simply be kept", () => {
  expect(problems({}, facts("1", { year3: [15.53, 17], year5: [17.2, 18] }))).toContain("can't be keep");
  expect(problems({}, facts("1", {}, { overlaps: [{ schemeCode: "2", name: "Two", percent: 50, asOf: "" }] }))).toContain("can't be keep");
});

test("a fund under 3 years old is watch or not enough data", () => {
  const young = facts("1", { year3: [null, 14], year5: [null], history: [1.9] });
  const cost = reason({ metric: "cost", value: 0.7, comparedValue: 0.9 });
  expect(problems({ verdict: "keep", ...cost }, young)).toContain("can't be keep");
  expect(problems({ verdict: "watch", ...cost }, young)).toBe("");
  expect(problems({ verdict: "not enough data", reasons: [] }, young)).toBe("");
  expect(problems({ verdict: "not enough data" })).toContain("can't be not enough data");
});

test("every verdict but not enough data needs a reason", () => {
  expect(problems({ reasons: [] })).toContain("reason");
});

test("an answer may only use the numbers it quotes, and those must be right", () => {
  const all = [facts("1"), facts("2", { cost: [1.5, 0.9] })];
  const quote = { schemeCode: "2", metric: "cost" as const, value: 1.5, comparedWith: "similar funds" as const, comparedValue: 0.9, otherFund: null };
  const check = (answer: string, quotes = [quote], question = "") => checkAnswer({ answer, quotes }, all, question).problems.join(" ");
  expect(check("It costs 1.5% a year, against 0.9% for similar funds.")).toBe("");
  expect(check("It returned 15.53%.")).toContain("15.53"); // true of the fund, but not quoted
  expect(check("It costs 1.5%.", [{ ...quote, schemeCode: "1" }])).toContain("1.5"); // another fund's cost
  expect(check("It costs 1.5%.", [{ ...quote, schemeCode: "9" }])).not.toBe("");
  expect(check("I can't say whether it will reach 20%.", [], "Will it reach 20%?")).toBe("");
});

test("a weak point has to be among the reasons, whatever the verdict", () => {
  const weak = facts("1", { year5: [15, 16], cost: [1.2, 0.9] });
  expect(problems({}, weak)).toMatch(/year5.*cost/);
  const quotes = [
    ...verdict().reasons,
    { ...verdict().reasons[0], metric: "year5" as const, value: 15, comparedValue: 16 },
    { ...verdict().reasons[0], metric: "cost" as const, value: 1.2, comparedValue: 0.9 },
  ];
  expect(problems({ reasons: quotes, summary: "Ahead of similar funds over 3 years, but behind over 5 years and dearer." }, weak)).toBe("");
});

test("without similar funds, being behind the index fund is the weak point", () => {
  expect(problems({ reasons: [{ metric: "year5", value: 17.2, comparedWith: "index fund", comparedValue: 15.5, otherFund: null }] }, facts("1", { year3: [10, null, 13], year5: [17.2, null, 15.5] }))).toContain("year3");
});

test("a comparison that both sides say is missing counts as no comparison", () => {
  const alone = facts("1", { year3: [15.53] });
  const checked = checkVerdict(verdict(reason({ comparedValue: null })), alone, [alone]);
  expect(checked.problems).toEqual([]);
  expect(checked.reasons[0]).toMatchObject({ comparedWith: "nothing", comparedValue: null });
});

// Ahead over 3 years (15.53 against 14.1) and 5 years (17.2 against 16), cheaper (0.7 against 0.9), 9.5 years old.
test.each([
  "It has higher 3 year returns and lower 5 year returns than similar funds, with a lower cost.",
  "Returns are lower than similar funds over 3 and 5 years.",
  "It trails similar funds over 5 years.",
  "Its 3 year return is below that of similar funds.",
  "It has a higher cost than similar funds.",
  "Its cost is higher than similar funds.",
  "It is too new, having a price history of less than 3 years.",
  "The 5-year return is lower than the index fund.",
])("catches words that say the opposite of the data: %s", (summary) => {
  expect(problems({ summary })).toContain("not what the data says");
});

test.each([
  "It has higher 3 and 5 year returns than similar funds, with a lower cost.",
  "Ahead of similar funds over 3 years, and its cost is lower.",
  "It beats the index fund over 3 and 5 years. Similar funds cost more.",
  "Good results at a low cost.",
])("accepts words that fit the data: %s", (summary) => {
  expect(problems({ summary })).toBe("");
});

test("what would change the verdict may describe the opposite", () => {
  expect(problems({ wouldChange: "Lower returns than similar funds over 3 and 5 years, or a higher cost." })).toBe("");
});

test("checks the words of an answer against the funds it quotes", () => {
  const all = [facts("1"), facts("2", { cost: [1.5, 0.9] })];
  const quote = { schemeCode: "1", metric: "cost" as const, value: 0.7, comparedWith: "similar funds" as const, comparedValue: 0.9, otherFund: null };
  expect(checkAnswer({ answer: "Its cost is higher than similar funds.", quotes: [quote] }, all, "").problems.join()).toContain("not what the data says");
  expect(checkAnswer({ answer: "Its cost is lower than similar funds.", quotes: [quote] }, all, "").problems).toEqual([]);
});

test("every problem with a verdict names its fund, so that the model knows which one to correct", () => {
  const fund = facts("1");
  const { problems: found } = checkVerdict(verdict({ summary: "Its cost is higher than similar funds, at 9.99%.", reasons: [] }), fund, [fund]);
  expect(found.length).toBeGreaterThan(2);
  for (const problem of found) expect(problem).toContain(fund.name);
});

test("a figure of the index fund labelled as similar funds gets the right label", () => {
  const alone = facts("1", { year3: [15.53, null, 13] });
  const checked = checkVerdict(verdict(reason({ comparedValue: 13 })), alone, [alone]);
  expect(checked.reasons[0]).toMatchObject({ comparedWith: "index fund", comparedValue: 13 });
});

test("can't be higher than similar funds that have no figure", () => {
  const alone = facts("1", { year3: [15.53, null, 13] });
  const reasons = [{ metric: "year3" as const, value: 15.53, comparedWith: "index fund" as const, comparedValue: 13, otherFund: null }];
  expect(problems({ reasons, summary: "It has higher 3 year returns than similar funds." }, alone)).toContain("not what the data says");
  expect(problems({ reasons, summary: "It has higher 3 year returns than the index fund." }, alone)).toBe("");
});

test("a fund with a 3 year return isn't too new", () => {
  expect(problems({ summary: "It is too new to judge on returns." })).toContain("not what the data says");
  expect(problems({ summary: "It is too new for a 5 year return." })).toBe("");
});

test("a wrong comparison comes back with the right one", () => {
  const fund = facts("1", { year5: [15, null, 15.5] }); // cheaper and ahead over 3 years, behind its index fund over 5
  const found = checkVerdict(verdict({ summary: "Its cost is higher." }), fund, [fund]).problems.join(" ");
  expect(found).toContain("3 year return is higher than similar funds, 5 year return is lower than the index fund, cost is lower than similar funds");
});
