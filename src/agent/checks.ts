import { z } from "zod";
import { MEASURES, type FundFacts } from "@/services/fundFacts";

/**
 * What the expert must hand in, and the checks it has to pass.
 *
 * WHY THIS FILE EXISTS
 * A language model writes what sounds likely. Mostly that is what the tools told it, but now and then
 * a digit changes, or one fund's cost lands on another. You can't prompt that away. So the expert
 * must say which figure each number is, and plain code looks that figure up again. Nothing here calls
 * a model, which also makes it easy to test.
 *
 * Schemas are explained in src/importers/mapColumns.ts. The `.describe()` texts are part of the prompt.
 */
export const quoteSchema = z.object({
  metric: z
    .enum([...MEASURES, "overlap"])
    .describe("Which figure this is. year1, year3 and year5 are yearly returns. history is the years of prices."),
  value: z.number().describe("The fund's own figure, copied exactly from a tool"),
  comparedWith: z
    .enum(["similar funds", "index fund", "nothing"])
    .describe("What the figure is compared with. Always 'nothing' for overlap, volatility, largestFall, share and history"),
  comparedValue: z.number().nullable().describe("The other figure, copied exactly from a tool, or null when compared with nothing"),
  otherFund: z.string().nullable().describe("For overlap: the schemeCode of the other fund. Otherwise null"),
});
export type Quote = z.infer<typeof quoteSchema>;

export const VERDICTS = ["keep", "watch", "review", "not enough data"] as const;

export const verdictSchema = z.object({
  schemeCode: z.string(),
  verdict: z.enum(VERDICTS),
  summary: z.string().describe("One or two short sentences in plain English saying why. No numbers here: they go in reasons"),
  reasons: z.array(quoteSchema).describe("One to four figures that led to the verdict, the most important first"),
  wouldChange: z.string().describe("One short sentence: what would change this verdict"),
});
export type Verdict = z.infer<typeof verdictSchema>;

export const answerSchema = z.object({
  answer: z.string().describe("The answer in a few short sentences of plain English, without Markdown"),
  quotes: z
    .array(quoteSchema.extend({ schemeCode: z.string().describe("The fund this figure belongs to") }))
    .describe("Every figure used in the answer. Empty if it uses none"),
});
export type Answer = z.infer<typeof answerSchema>;

/** A quote after checking: the exact stored numbers, the date they are from, and the name of `otherFund`. */
export type CheckedQuote = Quote & { asOf: string | null; otherName: string | null };

export const HIGH_OVERLAP = 50;
const DEARER_BY = 0.1; // percentage points a year. Less than this is no reason to switch funds.

/** Checks one verdict against the facts. `problems` are written for the model, so it can fix them. */
export function checkVerdict(verdict: Verdict, fund: FundFacts, all: FundFacts[]) {
  const { reasons, problems } = checkQuotes(verdict.reasons, fund);
  const ruled = ruleProblem(verdict, fund);
  if (ruled) problems.push(ruled);
  const unsaid = weakPoints(fund).filter((metric) => !verdict.reasons.some((reason) => reason.metric === metric));
  if (unsaid.length > 0) {
    problems.push(`${fund.name}: leaves out a weak point. Add ${unsaid.join(" and ")} to the reasons, with its comparison, and mention it in the summary.`);
  }

  const known = [...figuresOf(fund), ...fund.overlaps.map((other) => other.percent)];
  const inText = [
    ...unknownNumbers(`${verdict.summary} ${verdict.wouldChange}`, known, all),
    ...wrongWords(verdict.summary, [fund]), // not wouldChange, which says what isn't so yet
  ];
  problems.push(...inText.map((problem) => `${fund.name}: ${problem}`));
  if (inText.length > 0) problems.push(`${fund.name}: ${comparisons(fund)}`);
  return { reasons, problems };
}

/** Checks an answer to a question. It may use its own quotes, and numbers from the question. */
export function checkAnswer({ answer, quotes }: Answer, all: FundFacts[], question: string) {
  const problems: string[] = [];
  const checked = quotes.flatMap(({ schemeCode, ...quote }) => {
    const fund = all.find((f) => f.schemeCode === schemeCode);
    if (!fund) {
      problems.push(`There is no fund with schemeCode ${schemeCode}.`);
      return [];
    }
    const result = checkQuotes([quote], fund);
    problems.push(...result.problems);
    return result.reasons.map((reason) => ({ ...reason, schemeCode }));
  });
  const known = [...checked.flatMap((quote) => [quote.value, quote.comparedValue ?? quote.value]), ...numbersIn(question, all).map(Number)];
  problems.push(...unknownNumbers(answer, known, all));
  const quoted = all.filter((fund) => checked.some((quote) => quote.schemeCode === fund.schemeCode));
  problems.push(...wrongWords(answer, quoted));
  return { quotes: checked, problems };
}

function checkQuotes(quotes: Quote[], fund: FundFacts) {
  const problems: string[] = [];
  const reasons = quotes.flatMap((quote): CheckedQuote[] => {
    const { metric, value, comparedValue, otherFund } = quote;
    const wrong = (what: string) => {
      problems.push(`${fund.name}: ${what}`);
      return [];
    };

    if (metric === "overlap") {
      const other = fund.overlaps.find((o) => o.schemeCode === otherFund);
      if (!other) return wrong(`there is no overlap figure with fund ${otherFund}. otherFund must be a schemeCode from getOverlap.`);
      if (!matches(value, other.percent)) return wrong(`the overlap with ${other.name} is not ${value}.`);
      return [{ metric, value: other.percent, comparedWith: "nothing", comparedValue: null, otherFund, otherName: other.name, asOf: other.asOf }];
    }

    const figure = fund.measures[metric];
    // The one figure that is always below zero is often written as "a fall of 20%".
    const same = figure.value !== null && (matches(value, figure.value) || (metric === "largestFall" && matches(-value, figure.value)));
    if (!same) return wrong(`${metric} is not ${value}. The data says ${figure.value ?? "nothing, so leave it out"}.`);

    // The right figure under the wrong label is easy to put right.
    const isIndexFund = figure.similar === null && comparedValue !== null && figure.indexFund !== null && matches(comparedValue, figure.indexFund);
    const comparedWith = isIndexFund ? "index fund" : quote.comparedWith;
    const stored = { "similar funds": figure.similar, "index fund": figure.indexFund, nothing: null }[comparedWith];
    const noneToCompare = stored === null && comparedValue === null;
    if (comparedWith !== "nothing" && !noneToCompare && (stored === null || comparedValue === null || !matches(comparedValue, stored))) {
      return wrong(`${metric} of the ${comparedWith} is not ${comparedValue}. The data says ${stored ?? "nothing, so compare it with nothing"}.`);
    }
    return [{ metric, value: figure.value!, comparedWith: stored === null ? "nothing" : comparedWith, comparedValue: stored, otherFund: null, otherName: null, asOf: figure.asOf }];
  });
  return { reasons, problems };
}

/** The rules a verdict must follow whatever the model thinks. The prompt has them too. */
function ruleProblem({ verdict, reasons }: Verdict, fund: FundFacts): string | null {
  const { year3, year5, cost } = fund.measures;
  const behind = (against: "similar" | "indexFund") => {
    const lagging = [year3, year5].flatMap((figure) => {
      const other = figure[against];
      return figure.value === null || other === null ? [] : [figure.value < other];
    });
    return lagging.length > 0 && lagging.every(Boolean); // in each period there is a figure for
  };
  const highOverlap = fund.overlaps.some((other) => other.percent >= HIGH_OVERLAP);
  const not = (why: string) => `${fund.name} can't be ${verdict}: ${why}`;

  if (verdict !== "not enough data" && reasons.length === 0) return `${fund.name} needs at least one reason.`;
  if (year3.value === null) {
    if (verdict === "watch" || verdict === "not enough data" || (verdict === "review" && highOverlap)) return null;
    return not("it has no 3 year return. Use watch or not enough data.");
  }
  if (verdict === "not enough data") return year3.similar === null ? null : not("it has a 3 year return and similar funds to compare it with.");
  if (verdict === "review" && !behind("similar") && !behind("indexFund") && !isDearer(cost) && !highOverlap) {
    return not("it is not behind over both 3 and 5 years, not clearly dearer, and has no high overlap. Use keep or watch.");
  }
  if (verdict === "keep" && highOverlap) return not(`it has an overlap of ${HIGH_OVERLAP}% or more. Use watch or review.`);
  if (verdict === "keep" && behind("similar")) return not("it is behind similar funds over both 3 and 5 years. Use watch or review.");
  return null;
}

/** Where a fund does worse than similar funds, or than its index fund when there are none. */
function weakPoints({ measures: { year3, year5, cost } }: FundFacts): string[] {
  const behind = ({ value, similar, indexFund }: FundFacts["measures"]["year3"]) => {
    const other = similar ?? indexFund;
    return value !== null && other !== null && value < other;
  };
  return [behind(year3) && "year3", behind(year5) && "year5", isDearer(cost) && "cost"].filter((metric) => metric !== false);
}

const isDearer = ({ value, similar }: FundFacts["measures"]["cost"]) =>
  value !== null && similar !== null && value - similar >= DEARER_BY - 1e-9;

/** The true comparisons in words. A model corrects itself far better when it is told what is right. */
function comparisons({ measures: { year3, year5, cost } }: FundFacts): string {
  const said = Object.entries({ "3 year return": year3, "5 year return": year5, cost }).flatMap(([label, { value, similar, indexFund }]) => {
    const other = similar ?? indexFund;
    if (value === null) return [`${label} is not known`];
    if (other === null) return [`${label} has nothing to compare with`];
    return [`${label} is ${value === other ? "the same as" : value > other ? "higher than" : "lower than"} ${similar === null ? "the index fund" : "similar funds"}`];
  });
  return `the data says: ${said.join(", ")}.`;
}

const figuresOf = (fund: FundFacts) =>
  Object.values(fund.measures).flatMap(({ value, similar, indexFund }) => [value, similar, indexFund].filter((n) => n !== null));

function unknownNumbers(text: string, known: number[], all: FundFacts[]): string[] {
  return numbersIn(text, all)
    .filter((number) => !known.some((n) => matches(Math.abs(Number(number)), Math.abs(n), decimals(number))))
    .map((number) => `The text says ${number}, which is not in the data it quotes. Remove it or quote the right figure.`);
}

/** The numbers in a text that claim something. Names, dates, "3 years" and the 50% overlap limit don't. */
function numbersIn(text: string, all: FundFacts[]): string[] {
  const names = all.flatMap((fund) => [fund.name, fund.indexFund, fund.similarFunds]).filter((name) => name !== null);
  const month = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const rest = [...new Set(names)]
    .sort((a, b) => b.length - a.length)
    .reduce((left, name) => left.replaceAll(new RegExp(name.replace(/[^\w\s]/g, "\\$&"), "gi"), " "), text)
    .replace(/\b(nifty|bse|(?:large|mid|small|micro)(?:mid|small)?cap|momentum|quality)\s?\d+/gi, " ")
    .replace(new RegExp(`\\b(?:\\d{1,2}\\s+)?${month}\\s+(?:\\d{1,2},?\\s+)?\\d{4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, "gi"), " ")
    .replace(/\b[135](?:\s*(?:,|and|or|to|-)\s*[135])*[-\s]*(?:years?|yrs?)\b/gi, " ")
    .replace(new RegExp(`\\b${HIGH_OVERLAP}\\s?%`, "g"), " ");
  return (rest.match(/(?<![\w.])-?\d[\d,]*(?:\.\d+)?/g) ?? []).map((number) => number.replaceAll(",", ""));
}

const HIGHER = "higher|better|ahead|above|beats|beaten|outperforms";
const LOWER = "lower|worse|behind|below|trails|lags|underperforms";
const PERIOD = "([135])(?:(?:,| and| or) ([135]))?[- ]years?";
// Each finds a direction and what it is about. Nothing crosses a comma, a full stop or a second direction.
const GAP = `(?:(?!\\b(?:${HIGHER}|${LOWER}|costs?)\\b)[^.,;])*?`;
const CLAIMS = {
  returns: [`\\b(${HIGHER}|${LOWER}) (?:yearly )?${PERIOD}`, `\\b(${HIGHER}|${LOWER})\\b${GAP}\\b(?:over|for|in|on) (?:the last |both )?${PERIOD}`],
  returnsFirst: [`${PERIOD} returns? (?:is|are|was|were) (?:\\w+ )?(${HIGHER}|${LOWER})\\b`],
  cost: [`\\b(higher|lower) (?:yearly )?costs?\\b`, `\\bits (?:yearly )?costs? (?:is|are) (?:\\w+ )?(higher|lower|above|below)\\b`],
};

/**
 * Finds sentences that get a comparison the wrong way round. A model can copy "11.92 against 11.80"
 * correctly and still call it lower. This can't understand every sentence, but it knows the ways of
 * putting it that the prompt asks for. A claim passes when it is true of one of `funds`.
 */
function wrongWords(text: string, funds: FundFacts[]): string[] {
  if (funds.length === 0) return [];
  const problems: string[] = [];
  const say = (claim: string) => problems.push(`"${claim.trim()}" is not what the data says. Check what the fund is compared with, and which figure is higher.`);

  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const [saysSimilar, saysIndex] = [/similar/i.test(sentence), /index fund/i.test(sentence)];
    const isTrue = (measure: "year1" | "year3" | "year5" | "cost", word: string) =>
      funds.some(({ measures }) => {
        const { value, similar, indexFund } = measures[measure];
        const others = [saysSimilar && similar, saysIndex && indexFund, !saysSimilar && !saysIndex && (similar ?? indexFund)].filter((n) => typeof n === "number");
        if (value === null) return true; // nothing to check
        if (others.length === 0) return similar === null && indexFund === null; // compared with something that has no figure
        return others.some((other) => (new RegExp(`^(${HIGHER})$`, "i").test(word) ? value >= other : value <= other));
      });
    const find = (patterns: string[]) => patterns.flatMap((pattern) => [...sentence.matchAll(new RegExp(pattern, "gi"))]);

    const returns = [
      ...find(CLAIMS.returns).map(([claim, word, ...years]) => ({ claim, word, years })),
      ...find(CLAIMS.returnsFirst).map(([claim, first, second, word]) => ({ claim, word, years: [first, second] })),
    ];
    for (const { claim, word, years } of returns) {
      if (!years.filter(Boolean).every((n) => isTrue(`year${n}` as "year3", word))) say(claim);
    }
    for (const [claim, word] of find(CLAIMS.cost)) if (!isTrue("cost", word === "above" ? "higher" : word === "below" ? "lower" : word)) say(claim);

    const young = /\b(?:less than|under|below) ([135]) years?\b/i.exec(sentence);
    if (young && !funds.some(({ measures: { history } }) => history.value === null || history.value < Number(young[1]))) say(young[0]);
    const tooNew = /\btoo new\b(?! (?:for|to have))/i.exec(sentence);
    if (tooNew && !funds.some(({ measures }) => measures.year3.value === null)) say(tooNew[0]);
  }
  return problems;
}

const decimals = (number: string) => number.split(".")[1]?.length ?? 0;

/** Whether `said` is `stored`, perhaps rounded: 15.5 and 16 both match 15.53, but 15.4 doesn't. */
function matches(said: number, stored: number, places = decimals(String(said))): boolean {
  return Math.abs(said - stored) <= 0.5 / 10 ** places + 1e-9;
}
