import { shortFundName } from "@/app/format";
import { HIGH_OVERLAP } from "@/analytics/overlap";
import type { Review } from "@/db/reviews";
import type { FundFacts } from "@/services/fundFacts";
import type { AnswerPick, Point } from "./choices";
import { isComparable, standing } from "./judge";
import { quoteOf, type FundQuote } from "./quotes";
import { capital, list, nameOf, NOUNS, sentence, show, superlative, than, years } from "./wording";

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
    const written = write(
      point,
      isAll ? all : all.filter((fund) => point.schemeCodes.includes(fund.schemeCode)),
      isAll,
      lastReview,
    );
    if (typeof written === "string") {
      problems.push(written);
      continue;
    }
    sentences.push(...written.sentences);
    quotes.push(...written.quotes);
  }

  const trimmed = note.trim();
  const kept = trimmed && !CLAIM.test(trimmed) ? trimmed : null; // a lost note does no harm, a wrong one does
  if (sentences.length === 0 && !kept && problems.length === 0)
    problems.push("The answer is empty, or its note makes a claim. Put figures and comparisons in points.");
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
    "\\d(?! years?\\b)",
    "%",
    "per ?cent",
    "\\b(?:more|most|less|least|than|best|worst|top|above|below|ahead|behind|equal|same|only fund|good|great|well|poor(?:ly)?|bad(?:ly)?|strong(?:ly)?|weak(?:ly)?|excellent|safe|risky|expensive|cheap|dear|high|low|large|small)(?:er|est)?\\b",
    "\\b(?:better|worse|worst|beat\\w*|lag\\w*|trail\\w*|(?:out|under)perform\\w*|exceed\\w*|r[io]se\\w*|fell|fall\\w*|gain\\w*|los[et]\\w*|grew|doubl\\w*)\\b",
    "\\b(?:should|must|buy|sell|switch|invest more|recommend\\w*|will|expect\\w*)\\b",
  ].join("|"),
  "i",
);

type Written = { sentences: string[]; quotes: FundQuote[] };

/** Writes one point. Returns a text for the model when the point makes no sense. */
function write(point: Point, funds: FundFacts[], isAll: boolean, lastReview: Review | null): Written | string {
  const { kind, metric, comparedWith } = point;
  if (kind === "verdict") return writeVerdicts(funds, lastReview);
  if (metric === "overlap") return writeOverlap(kind, funds, isAll);

  const found = funds.flatMap((fund) => quoteOf(fund, metric, comparedWith) ?? []);
  switch (kind) {
    case "figure":
      return writeFigures(metric, found, without(funds, found));
    case "highest":
    case "lowest":
      return writeExtreme(kind, metric, found, without(funds, found), isAll);
    case "ahead":
    case "behind":
      if (!isComparable(metric))
        return `${metric} has no figure for similar funds. Use kind figure, highest or lowest.`;
      return writeComparison(kind, metric, comparedWith, funds, found);
  }
}

type SingleMetric = Exclude<Point["metric"], "overlap">;

/** The names of the funds that have no figure. */
const without = (funds: FundFacts[], found: FundQuote[]) =>
  funds.filter((fund) => !found.some((quote) => quote.schemeCode === fund.schemeCode)).map(nameOf);

function writeVerdicts(funds: FundFacts[], lastReview: Review | null): Written {
  const sentences: string[] = [];
  const quotes: FundQuote[] = [];
  for (const { schemeCode, name } of funds) {
    const last = lastReview?.verdicts.find((verdict) => verdict.schemeCode === schemeCode);
    if (!last) {
      sentences.push(`${shortFundName(name)} has not been reviewed yet.`);
      continue;
    }
    sentences.push(`${shortFundName(name)} is marked ${last.verdict}. ${last.summary}`);
    quotes.push(...last.reasons.map((reason) => ({ ...reason, schemeCode, name })));
  }
  return { sentences, quotes };
}

function writeFigures(metric: SingleMetric, found: FundQuote[], missing: string[]): Written {
  return {
    sentences: [...found.map(sentence), ...missing.map((name) => `There is no ${NOUNS[metric].noun} for ${name}.`)],
    quotes: found,
  };
}

/** Which fund has the highest or lowest figure. Several funds can share it. */
function writeExtreme(
  kind: "highest" | "lowest",
  metric: SingleMetric,
  found: FundQuote[],
  missing: string[],
  isAll: boolean,
): Written {
  if (found.length === 0) return { sentences: [`There is no ${NOUNS[metric].noun} for these funds.`], quotes: [] };

  // A fall is below zero, so the largest one is the lowest number.
  const wantsMax = (kind === "highest") !== (metric === "largestFall");
  const best = (wantsMax ? Math.max : Math.min)(...found.map((quote) => quote.value));
  const winners = found.filter((quote) => quote.value === best);
  const claim = `${list(winners.map(nameOf))} ${superlative(metric, kind, winners.length > 1)}`;

  if (isAll) {
    const scope = missing.length > 0 ? `the ${found.length} funds with a figure` : `your ${found.length} funds`;
    return { sentences: [`${claim} of ${scope}: ${show(metric, best)}.`], quotes: winners };
  }
  return {
    sentences: [`Of ${list(found.map(nameOf))}, ${claim}: ${show(metric, best)}.${noFigure(missing)}`],
    quotes: winners,
  };
}

/** Which funds do better or worse than similar funds, or than the index fund. */
function writeComparison(
  kind: "ahead" | "behind",
  metric: "year1" | "year3" | "year5" | "cost",
  comparedWith: Point["comparedWith"],
  funds: FundFacts[],
  found: FundQuote[],
): Written {
  const wanted = metric === "cost" ? (kind === "ahead" ? "cheaper" : "dearer") : kind;
  const compared = found.filter((quote) => quote.comparedValue !== null && quote.comparedWith === comparedWith);
  const matching = compared.filter((quote) => standing(metric, quote.value, quote.comparedValue!) === wanted);

  const whom = comparedWith === "similar funds" ? "similar funds" : "the index fund";
  const over = metric === "cost" ? "" : ` over ${years(metric)}`;
  const names = matching.length > 0 ? list(matching.map(nameOf)) : "none of them";
  return {
    sentences: [`${capital(than(wanted, whom))}${over}: ${names}.${noFigure(without(funds, compared))}`],
    quotes: matching,
  };
}

const noFigure = (names: string[]) => (names.length > 0 ? ` No figure for ${list(names)}.` : "");

/** Overlap belongs to two funds and not to one, so it has sentences of its own. */
function writeOverlap(kind: Exclude<Point["kind"], "verdict">, funds: FundFacts[], isAll: boolean): Written | string {
  const pairs = overlapPairs(funds);
  const high = `High is from ${HIGH_OVERLAP}%.`;
  const both = (pair: FundQuote) => `${nameOf(pair)} and ${shortFundName(pair.otherName!)}`;

  if (pairs.length === 0) {
    const whom = isAll ? "your funds" : list(funds.map(nameOf));
    return { sentences: [`There is no overlap figure for ${whom}. A stock list may be missing.`], quotes: [] };
  }
  if (kind === "figure") {
    const shown = pairs.slice(0, 4);
    return {
      sentences: [[...shown.map((pair) => `${both(pair)} overlap by ${pair.value}%.`), high].join(" ")],
      quotes: shown,
    };
  }
  if (kind === "highest" || kind === "lowest") {
    const isBetter = (a: number, b: number) => (kind === "highest" ? a > b : a < b);
    const best = pairs.reduce((winner, pair) => (isBetter(pair.value, winner.value) ? pair : winner));
    const covered = new Set(pairs.flatMap((pair) => [pair.schemeCode, pair.otherFund]));
    const missing = isAll ? [] : funds.filter((fund) => !covered.has(fund.schemeCode)).map(nameOf);
    const claim = `overlap the ${kind === "highest" ? "most" : "least"} of ${isAll ? "your" : "these"} funds`;
    return { sentences: [`${both(best)} ${claim}: ${best.value}%. ${high}${noFigure(missing)}`], quotes: [best] };
  }
  return "Overlap has no figure for similar funds. Use kind figure, highest or lowest.";
}

/** The overlaps among these funds. Each pair is stored under both of its funds: this keeps the first. */
function overlapPairs(funds: FundFacts[]): FundQuote[] {
  const codes = new Set(funds.map((fund) => fund.schemeCode));
  const pairs = new Map<string, FundQuote>();
  for (const fund of funds) {
    for (const other of fund.overlaps) {
      const key = [fund.schemeCode, other.schemeCode].sort().join("-");
      const quote = quoteOf(fund, "overlap", "similar funds", other.schemeCode);
      if (quote && codes.has(other.schemeCode) && !pairs.has(key)) pairs.set(key, quote);
    }
  }
  return [...pairs.values()];
}
