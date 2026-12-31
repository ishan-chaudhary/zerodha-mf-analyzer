import { z } from "zod";
import { shortFundName } from "@/app/format";
import type { Review, SavedVerdict } from "@/db/reviews";
import { MEASURES, type Figure, type FundFacts } from "@/services/fundFacts";

/**
 * What the expert must hand in, and how that becomes something you can read.
 *
 * WHY THE MODEL DOESN'T WRITE THE SENTENCES
 * A language model writes what sounds likely. It copies "11.92 against 11.80" correctly and still
 * calls it lower, or names the second most expensive fund as the most expensive. Checking free text
 * for that doesn't work: there are too many ways to say the same thing.
 *
 * So the work is split. The model does what it is good at: understanding a question, and deciding
 * which figures matter. It hands in choices such as { kind: "highest", metric: "cost" }. Code looks
 * the figures up, compares them and writes the sentence. This is a common way to use an LLM where
 * mistakes are costly: let it pick from things that are true, instead of stating things itself.
 *
 * Schemas are explained in src/importers/mapColumns.ts. The `.describe()` texts are part of the prompt.
 */
const METRICS = [...MEASURES, "overlap"] as const;
type Metric = (typeof METRICS)[number];
const metricSchema = z
  .enum(METRICS)
  .describe("year1, year3 and year5 are yearly returns. cost is the yearly cost. history is the years of prices. share is the part of the portfolio");
const comparedWithSchema = z.enum(["similar funds", "index fund"]).describe("What to compare with. Use 'similar funds' unless the user asks about the index fund");

export const VERDICTS = ["keep", "watch", "review", "not enough data"] as const;

export const verdictSchema = z.object({
  schemeCode: z.string(),
  verdict: z.enum(VERDICTS).describe("One of the fund's possibleVerdicts"),
  reasons: z
    .array(z.object({ metric: metricSchema, comparedWith: comparedWithSchema, otherFund: z.string().nullable().describe("For overlap: the schemeCode of the other fund. Otherwise null") }))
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
  points: z.array(pointSchema).describe("What to tell the user, the most important first. One to four. Empty when the question isn't about their funds"),
  note: z
    .string()
    .describe("One short sentence to add, or an empty string. No numbers, no comparisons, no judgement and no advice: those come from points"),
});
export type AnswerPick = z.infer<typeof answerSchema>;

/** One figure behind a verdict or an answer, straight from the facts. */
export type CheckedQuote = {
  metric: Metric;
  value: number;
  comparedWith: "similar funds" | "index fund" | "nothing";
  comparedValue: number | null;
  /** For overlap: the other fund. */
  otherFund: string | null;
  otherName: string | null;
  asOf: string | null;
};
type FundQuote = CheckedQuote & { schemeCode: string; name: string };

export const HIGH_OVERLAP = 50;

type Standing = "ahead" | "behind" | "about the same" | "cheaper" | "dearer";

/**
 * How a figure compares with another. Small gaps don't count: half a percentage point a year for
 * returns, 0.1 for cost. Without that, half of all index funds would be "behind", because they all
 * return nearly the same.
 */
export function standing(metric: "year1" | "year3" | "year5" | "cost", value: number, other: number): Standing {
  const [gap, enough] = [value - other, metric === "cost" ? 0.1 : 0.5];
  if (Math.abs(gap) < enough - 1e-9) return "about the same";
  if (metric === "cost") return gap > 0 ? "dearer" : "cheaper";
  return gap > 0 ? "ahead" : "behind";
}

const isComparable = (metric: Metric) => metric === "year1" || metric === "year3" || metric === "year5" || metric === "cost";
const highOverlaps = (fund: FundFacts) => fund.overlaps.filter((other) => other.percent >= HIGH_OVERLAP);

/** Behind in each of the 3 and 5 year periods that there is a figure for. */
function isBehind({ measures: { year3, year5 } }: FundFacts, against: "similar" | "indexFund"): boolean {
  const compared = (["year3", "year5"] as const).flatMap((metric) => {
    const figure = { year3, year5 }[metric];
    const other = figure[against];
    return figure.value === null || other === null ? [] : [standing(metric, figure.value, other)];
  });
  return compared.length > 0 && compared.every((result) => result === "behind");
}

const isDearer = ({ measures: { cost } }: FundFacts) =>
  cost.value !== null && cost.similar !== null && standing("cost", cost.value, cost.similar) === "dearer";

/** The verdicts that fit the facts. The model picks one of these. */
export function possibleVerdicts(fund: FundFacts): VerdictPick["verdict"][] {
  const { year3 } = fund.measures;
  const overlapping = highOverlaps(fund).length > 0;
  if (year3.value === null) return overlapping ? ["watch", "review", "not enough data"] : ["watch", "not enough data"];
  const behind = isBehind(fund, "similar");
  return VERDICTS.filter((verdict) => {
    if (verdict === "keep") return !overlapping && !behind;
    if (verdict === "review") return overlapping || behind || isBehind(fund, "indexFund") || isDearer(fund);
    if (verdict === "not enough data") return year3.similar === null;
    return true;
  });
}

/** Turns the model's pick for one fund into a verdict to show. `problems` are written for the model. */
export function verdictFrom({ schemeCode, verdict, reasons }: VerdictPick, fund: FundFacts) {
  const problems: string[] = [];
  const possible = possibleVerdicts(fund);
  if (!possible.includes(verdict)) problems.push(`${fund.name} (${schemeCode}) can't be ${verdict}. The figures only allow ${possible.join(" or ")}.`);

  const { summary, metrics } = summarise(fund);
  const quotes = [
    ...metrics.map((metric) => quoteOf(fund, metric)),
    ...highOverlaps(fund).map((other) => quoteOf(fund, "overlap", "similar funds", other.schemeCode)),
    ...reasons.map((reason) => quoteOf(fund, reason.metric, reason.comparedWith, reason.otherFund)),
  ].filter((quote) => quote !== null);
  const unique = quotes.filter((quote, i) => quotes.findIndex((q) => q.metric === quote.metric && q.otherFund === quote.otherFund) === i);
  const checked: Omit<SavedVerdict, "name" | "facts"> = { schemeCode, verdict, summary, reasons: unique.map(withoutFund), wouldChange: whatWouldChange(fund, verdict) };
  return { verdict: checked, problems };
}

/** A verdict belongs to one fund, so its figures needn't name it. */
const withoutFund = ({ metric, value, comparedWith, comparedValue, otherFund, otherName, asOf }: FundQuote): CheckedQuote => ({
  metric, value, comparedWith, comparedValue, otherFund, otherName, asOf,
});

/** One or two sentences on how a fund does, and the metrics they are based on. */
function summarise(fund: FundFacts): { summary: string; metrics: Metric[] } {
  const { year3, year5, cost, history } = fund.measures;
  const sentences: string[] = [];
  const metrics: Metric[] = [];

  if (year3.value === null) {
    const tooNew = history.value !== null && history.value < 3;
    sentences.push(tooNew ? `Too new to judge: ${history.value} years of prices.` : "No 3 year return to judge it on.");
    metrics.push("history");
  } else {
    const against = year3.similar !== null || year5.similar !== null ? "similar" : "indexFund";
    const periods = (["year3", "year5"] as const).flatMap((metric) => {
      const figure = fund.measures[metric];
      const other = figure[against];
      return figure.value === null || other === null ? [] : [{ metric, result: standing(metric, figure.value, other) }];
    });
    const groups = (["ahead", "about the same", "behind"] as const).flatMap((result) => {
      const years = periods.filter((period) => period.result === result).map((period) => period.metric.slice(4));
      return years.length > 0 ? [{ result, years: `over ${years.join(" and ")} years` }] : [];
    });
    const whom = against === "similar" ? "similar funds" : "its index fund";
    const [first, ...rest] = groups;
    sentences.push(
      first
        ? `${capital(than(first.result, whom))} ${first.years}${rest.map(({ result, years }) => `, ${result} ${years}`).join("")}.`
        : cost.similar !== null
          ? "Too few similar funds with a 3 year return to compare it with."
          : "No similar funds to compare its returns with.",
    );
    metrics.push("year3", ...periods.map((period) => period.metric).filter((metric) => metric !== "year3"));
  }

  if (cost.value !== null && cost.similar !== null) {
    const result = standing("cost", cost.value, cost.similar);
    sentences.push(result === "about the same" ? "Costs about the same as similar funds." : `${capital(result)} than similar funds.`);
    metrics.push("cost");
  }
  for (const other of highOverlaps(fund)) sentences.push(`${other.percent}% the same as ${shortFundName(other.name)}.`);
  return { summary: sentences.join(" "), metrics };
}

function whatWouldChange(fund: FundFacts, verdict: VerdictPick["verdict"]): string {
  const { year3, history } = fund.measures;
  if (year3.value === null) {
    return history.value !== null && history.value < 3 ? "Three years of prices, so that its returns can be compared." : "A 3 year return to compare.";
  }
  if (verdict === "keep") return `Falling behind similar funds over both 3 and 5 years, or an overlap of ${HIGH_OVERLAP}% or more with another of your funds.`;
  const changes = [
    highOverlaps(fund).length > 0 && `less than ${HIGH_OVERLAP}% overlap with your other funds`,
    isBehind(fund, "similar") && "catching up with similar funds over 3 or 5 years",
    !isBehind(fund, "similar") && isBehind(fund, "indexFund") && "catching up with its index fund over 3 or 5 years",
    isDearer(fund) && "a cost close to that of similar funds",
  ].filter((change) => change !== false);
  if (changes.length > 0) return `${capital(changes.join(", or "))}.`;
  return year3.similar === null ? "Enough similar funds with a 3 year return to compare it with." : "A clear lead or a clear lag over both 3 and 5 years.";
}

/** Looks a figure up. Null when there is none. */
function quoteOf(fund: FundFacts, metric: Metric, comparedWith: "similar funds" | "index fund" = "similar funds", otherFund: string | null = null): FundQuote | null {
  const owner = { schemeCode: fund.schemeCode, name: fund.name };
  if (metric === "overlap") {
    const other = fund.overlaps.find((o) => o.schemeCode === otherFund);
    return other ? { metric, value: other.percent, comparedWith: "nothing", comparedValue: null, otherFund, otherName: other.name, asOf: other.asOf, ...owner } : null;
  }
  const figure: Figure = fund.measures[metric];
  if (figure.value === null) return null;
  const wanted = comparedWith === "similar funds" ? figure.similar : figure.indexFund;
  const [label, value] = wanted !== null ? [comparedWith, wanted] : figure.similar !== null ? (["similar funds", figure.similar] as const) : (["index fund", figure.indexFund] as const);
  return { metric, value: figure.value, comparedWith: value === null ? "nothing" : label, comparedValue: value, otherFund: null, otherName: null, asOf: figure.asOf, ...owner };
}

/** Turns the points the model picked into sentences and the figures behind them. */
export function answerFrom({ points, note }: AnswerPick, all: FundFacts[], lastReview: Review | null) {
  const problems: string[] = [];
  const sentences: string[] = [];
  const quotes: FundQuote[] = [];

  for (const point of points) {
    const unknown = point.schemeCodes.filter((code) => !all.some((fund) => fund.schemeCode === code));
    if (unknown.length > 0) {
      problems.push(`There is no fund with schemeCode ${unknown.join(", ")}. Use listFunds.`);
      continue;
    }
    const isAll = point.schemeCodes.length === 0;
    const written = write(point, isAll ? all : all.filter((fund) => point.schemeCodes.includes(fund.schemeCode)), isAll, lastReview);
    if (typeof written === "string") {
      problems.push(written);
      continue;
    }
    sentences.push(...written.sentences);
    quotes.push(...written.quotes);
  }

  const trimmed = note.trim();
  const kept = trimmed && !CLAIM.test(trimmed) ? trimmed : null; // a lost note does no harm, a wrong one does
  if (sentences.length === 0 && !kept && problems.length === 0) problems.push("The answer is empty, or its note makes a claim. Put figures and comparisons in points.");
  return {
    answer: [...new Set(sentences)].join("\n"),
    note: kept,
    quotes: quotes.filter((quote, i) => quotes.findIndex((q) => JSON.stringify(q) === JSON.stringify(quote)) === i),
    problems,
  };
}

/** What a note may not contain: figures, comparisons, judgements and advice. "3 years" is fine. */
const CLAIM = new RegExp(
  [
    "\\d(?! years?\\b)", "%", "per ?cent",
    "\\b(?:more|most|less|least|than|best|worst|top|above|below|ahead|behind|equal|same|only fund|good|great|well|poor(?:ly)?|bad(?:ly)?|strong(?:ly)?|weak(?:ly)?|excellent|safe|risky|expensive|cheap|dear|high|low|large|small)(?:er|est)?\\b",
    "\\b(?:better|worse|worst|beat\\w*|lag\\w*|trail\\w*|(?:out|under)perform\\w*|exceed\\w*|r[io]se\\w*|fell|fall\\w*|gain\\w*|los[et]\\w*|grew|doubl\\w*)\\b",
    "\\b(?:should|must|buy|sell|switch|invest more|recommend\\w*|will|expect\\w*)\\b",
  ].join("|"),
  "i",
);

type Written = { sentences: string[]; quotes: FundQuote[] };

/** Writes one point. Returns a text for the model when the point makes no sense. */
function write({ kind, metric, comparedWith }: Point, funds: FundFacts[], isAll: boolean, lastReview: Review | null): Written | string {
  if (kind === "verdict") {
    const verdicts = funds.map((fund) => ({ name: shortFundName(fund.name), fund, last: lastReview?.verdicts.find((v) => v.schemeCode === fund.schemeCode) }));
    return {
      sentences: verdicts.map(({ name, last }) => (last ? `${name} is marked ${last.verdict}. ${last.summary}` : `${name} has not been reviewed yet.`)),
      quotes: verdicts.flatMap(({ fund, last }) => (last?.reasons ?? []).map((reason) => ({ ...reason, schemeCode: fund.schemeCode, name: fund.name }))),
    };
  }
  if (metric === "overlap") return writeOverlap(kind, funds, isAll);

  const found = funds.flatMap((fund) => quoteOf(fund, metric, comparedWith) ?? []);
  const without = funds.filter((fund) => !found.some((quote) => quote.schemeCode === fund.schemeCode));

  if (kind === "figure") {
    return { sentences: [...found.map(sentence), ...without.map((fund) => `There is no ${NOUNS[metric].noun} for ${shortFundName(fund.name)}.`)], quotes: found };
  }

  if (kind === "highest" || kind === "lowest") {
    if (found.length === 0) return { sentences: [`There is no ${NOUNS[metric].noun} for these funds.`], quotes: [] };
    // A fall is below zero, so the largest one is the lowest number.
    const wantsMax = (kind === "highest") !== (metric === "largestFall");
    const best = (wantsMax ? Math.max : Math.min)(...found.map((quote) => quote.value));
    const winners = found.filter((quote) => quote.value === best);
    const does = superlative(metric, kind, winners.length > 1);
    const scope = !isAll ? "" : without.length > 0 ? ` of the ${found.length} funds with a figure` : ` of your ${found.length} funds`;
    const start = isAll ? "" : `Of ${list(found.map(nameOf))}, `;
    const missing = isAll || without.length === 0 ? "" : ` No figure for ${list(without.map(nameOf))}.`;
    return { sentences: [`${start}${list(winners.map(nameOf))} ${does}${scope}: ${show(metric, best)}.${missing}`], quotes: winners };
  }

  if (!isComparable(metric)) return `${metric} has no figure for similar funds. Use kind figure, highest or lowest.`;
  const wanted = metric === "cost" ? (kind === "ahead" ? "cheaper" : "dearer") : kind;
  const compared = found.filter((quote) => quote.comparedValue !== null && quote.comparedWith === comparedWith);
  const matching = compared.filter((quote) => standing(metric, quote.value, quote.comparedValue!) === wanted);
  const nothing = funds.filter((fund) => !compared.some((quote) => quote.schemeCode === fund.schemeCode));
  const over = metric === "cost" ? "" : ` over ${years(metric)}`;
  const whom = comparedWith === "similar funds" ? "similar funds" : "the index fund";
  return {
    sentences: [
      `${capital(than(wanted, whom))}${over}: ${matching.length > 0 ? list(matching.map(nameOf)) : "none of them"}.` +
        (nothing.length > 0 ? ` No figure for ${list(nothing.map(nameOf))}.` : ""),
    ],
    quotes: matching,
  };
}

function writeOverlap(kind: Point["kind"], funds: FundFacts[], isAll: boolean): Written | string {
  const codes = funds.map((fund) => fund.schemeCode);
  // Each pair is stored under both of its funds. Keep the one that comes first.
  const pairs = funds
    .flatMap((fund) => fund.overlaps.flatMap((other) => (codes.indexOf(other.schemeCode) === -1 ? [] : (quoteOf(fund, "overlap", "similar funds", other.schemeCode) ?? []))))
    .filter((pair, i, list) => list.findIndex((p) => [p.schemeCode, p.otherFund].includes(pair.schemeCode) && [p.schemeCode, p.otherFund].includes(pair.otherFund!)) === i);
  const high = `High is from ${HIGH_OVERLAP}%.`;
  const both = (pair: FundQuote) => `${nameOf(pair)} and ${shortFundName(pair.otherName!)}`;

  if (pairs.length === 0) return { sentences: [`There is no overlap figure for ${isAll ? "your funds" : list(funds.map(nameOf))}. A stock list may be missing.`], quotes: [] };
  if (kind === "figure") return { sentences: [[...pairs.slice(0, 4).map((pair) => `${both(pair)} overlap by ${pair.value}%.`), high].join(" ")], quotes: pairs.slice(0, 4) };
  if (kind === "highest" || kind === "lowest") {
    const best = pairs.reduce((a, b) => ((kind === "highest" ? b.value > a.value : b.value < a.value) ? b : a));
    const covered = new Set(pairs.flatMap((pair) => [pair.schemeCode, pair.otherFund]));
    const without = isAll ? [] : funds.filter((fund) => !covered.has(fund.schemeCode));
    const scope = isAll ? " of your funds" : " of these funds";
    return {
      sentences: [`${both(best)} overlap the ${kind === "highest" ? "most" : "least"}${scope}: ${best.value}%. ${high}${without.length > 0 ? ` No figure for ${list(without.map(nameOf))}.` : ""}`],
      quotes: [best],
    };
  }
  return "Overlap has no figure for similar funds. Use kind figure, highest or lowest.";
}

const NOUNS: Record<Exclude<Metric, "overlap">, { noun: string; most: string; least: string }> = {
  year1: { noun: "1 year return", most: "highest", least: "lowest" },
  year3: { noun: "3 year return", most: "highest", least: "lowest" },
  year5: { noun: "5 year return", most: "highest", least: "lowest" },
  cost: { noun: "yearly cost", most: "highest", least: "lowest" },
  volatility: { noun: "volatility", most: "highest", least: "lowest" },
  largestFall: { noun: "fall in the last 3 years", most: "largest", least: "smallest" },
  share: { noun: "share of your portfolio", most: "largest", least: "smallest" },
  history: { noun: "price history", most: "longest", least: "shortest" },
};

function superlative(metric: Exclude<Metric, "overlap">, kind: "highest" | "lowest", plural: boolean): string {
  if (metric === "cost") return `${plural ? "cost" : "costs"} the ${kind === "highest" ? "most" : "least"}`;
  const { noun, most, least } = NOUNS[metric];
  return `${plural ? "have" : "has"} the ${kind === "highest" ? most : least} ${noun}`;
}

/** 15.53 -> "15.53% a year", with the sign and unit that fit the metric. */
function show(metric: Exclude<Metric, "overlap">, value: number): string {
  if (metric === "history") return `${value} years`;
  if (metric === "share") return `${value.toFixed(1)}%`;
  return `${value.toFixed(2)}%${["year3", "year5", "cost"].includes(metric) ? " a year" : ""}`;
}

const years = (metric: "year1" | "year3" | "year5") => (metric === "year1" ? "1 year" : `${metric.slice(4)} years`);

/** One figure as a sentence: "Beta costs 1.20% a year, dearer than similar funds (0.90%)." */
function sentence(quote: FundQuote): string {
  const { metric, value, comparedWith, comparedValue } = quote;
  const name = nameOf(quote);
  switch (metric) {
    case "overlap":
      return "";
    case "volatility":
      return `${name} has a volatility of ${show(metric, value)}.`;
    case "largestFall":
      return `${name} fell ${Math.abs(value).toFixed(2)}% at its worst in the last 3 years.`;
    case "share":
      return `${name} is ${show(metric, value)} of your portfolio.`;
    case "history":
      return `${name} has ${value} years of prices.`;
    default: {
      const whom = comparedWith === "index fund" ? "the index fund" : "similar funds";
      const compared = comparedValue === null ? "" : `, ${than(standing(metric, value, comparedValue), whom)} (${comparedValue.toFixed(2)}%)`;
      return metric === "cost" ? `${name} costs ${show(metric, value)}${compared}.` : `${name} returned ${show(metric, value)} over ${years(metric)}${compared}.`;
    }
  }
}

const than = (result: Standing, whom: string) =>
  ({ ahead: `ahead of ${whom}`, behind: `behind ${whom}`, "about the same": `about the same as ${whom}`, cheaper: `cheaper than ${whom}`, dearer: `dearer than ${whom}` })[result];
const nameOf = ({ name }: { name: string }) => shortFundName(name);
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
