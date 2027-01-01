import { shortFundName } from "@/app/format";
import { HIGH_OVERLAP } from "@/analytics/overlap";
import type { SavedVerdict } from "@/db/reviews";
import type { FundFacts } from "@/services/fundFacts";
import type { Metric, Verdict, VerdictPick } from "./choices";
import { highOverlaps, isBehind, isDearer, possibleVerdicts, standing } from "./judge";
import { quoteOf, withoutFund } from "./quotes";
import { capital, than } from "./wording";

/** Turns the model's pick for one fund into a verdict to show. `problems` are written for the model. */
export function verdictFrom({ schemeCode, verdict, reasons }: VerdictPick, fund: FundFacts) {
  const problems: string[] = [];
  const possible = possibleVerdicts(fund);
  if (!possible.includes(verdict))
    problems.push(`${fund.name} (${schemeCode}) can't be ${verdict}. The figures only allow ${possible.join(" or ")}.`);

  const { summary, metrics } = summarise(fund);
  const quotes = [
    ...metrics.map((metric) => quoteOf(fund, metric)),
    ...highOverlaps(fund).map((other) => quoteOf(fund, "overlap", "similar funds", other.schemeCode)),
    ...reasons.map((reason) => quoteOf(fund, reason.metric, reason.comparedWith, reason.otherFund)),
  ].filter((quote) => quote !== null);
  const unique = quotes.filter(
    (quote, i) => quotes.findIndex((q) => q.metric === quote.metric && q.otherFund === quote.otherFund) === i,
  );
  const checked: Omit<SavedVerdict, "name" | "facts"> = {
    schemeCode,
    verdict,
    summary,
    reasons: unique.map(withoutFund),
    wouldChange: whatWouldChange(fund, verdict),
  };
  return { verdict: checked, problems };
}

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
    sentences.push(
      result === "about the same" ? "Costs about the same as similar funds." : `${capital(result)} than similar funds.`,
    );
    metrics.push("cost");
  }
  for (const other of highOverlaps(fund)) sentences.push(`${other.percent}% the same as ${shortFundName(other.name)}.`);
  return { summary: sentences.join(" "), metrics };
}

function whatWouldChange(fund: FundFacts, verdict: Verdict): string {
  const { year3, history } = fund.measures;
  if (year3.value === null) {
    return history.value !== null && history.value < 3
      ? "Three years of prices, so that its returns can be compared."
      : "A 3 year return to compare.";
  }
  if (verdict === "keep")
    return `Falling behind similar funds over both 3 and 5 years, or an overlap of ${HIGH_OVERLAP}% or more with another of your funds.`;
  const changes = [
    highOverlaps(fund).length > 0 && `less than ${HIGH_OVERLAP}% overlap with your other funds`,
    isBehind(fund, "similar") && "catching up with similar funds over 3 or 5 years",
    !isBehind(fund, "similar") && isBehind(fund, "indexFund") && "catching up with its index fund over 3 or 5 years",
    isDearer(fund) && "a cost close to that of similar funds",
  ].filter((change) => change !== false);
  if (changes.length > 0) return `${capital(changes.join(", or "))}.`;
  return year3.similar === null
    ? "Enough similar funds with a 3 year return to compare it with."
    : "A clear lead or a clear lag over both 3 and 5 years.";
}
