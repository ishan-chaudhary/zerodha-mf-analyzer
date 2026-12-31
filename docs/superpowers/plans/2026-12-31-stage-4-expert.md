# Stage 4: The Expert Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Give each fund a reasoned verdict, compared with similar funds and an index fund, and answer follow-up questions.

**Architecture:** The weekly refresh stores returns and costs of every Direct Growth plan in India. Code turns stored data into one table of facts per held fund. A Vercel AI SDK agent reads those facts through tools and returns structured verdicts. Code checks each quoted number and each rule before anything is saved or shown.

**Spec:** docs/superpowers/specs/2026-12-30-mutual-fund-tracker-design.md, sections 4 and 5.

## Global Constraints

- Gemini gets fund names, percentages and public data only: never rupee amounts, units, client ID or PAN.
- Verdicts: keep, watch, review, not enough data. Overlap from 50% is high.
- A mismatch triggers one retry, then an error message. The last saved verdicts stay.
- AI SDK code has teaching comments. The model is set in `src/agent/model.ts` only.
- The screen says: "These are automated observations, not professional financial advice."

## Sources (checked 31 Dec 2026)

- Past prices of all funds on one day: `https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt=30-Dec-2021&todt=30-Dec-2021`. About 8,000 rows on a working day, a few hundred on a weekend or holiday, so step back until a day has 3,000.
- Costs of all funds: `https://www.amfiindia.com/api/populate-te-rdata-revised?MF_ID=All&Month=11-2026&strCat=-1&strType=1&excel=true`. 4 MB, about 20 s, one row per fund per day. Downloaded once per month. Matched by fund name (1,767 of 1,827).

## Decisions

- Similar funds: same AMFI category after joining its old and new spellings. Index funds: same index, read from the name. Gold: gold funds of funds. At least 3 others, or there is no comparison.
- Benchmarks: UTI Nifty 50 (120716) for large cap, Motilal Oswal Nifty Midcap 150 (147622) for mid cap, Nifty Smallcap 250 (147623) for small cap, Nifty 500 (147625) for other share funds. None for index, debt and gold funds.
- Volatility and largest fall are shown for your fund only: comparing them needs the full history of every similar fund.
- AMFI's official cost replaces the unofficial one where the name matches.

## Tasks

1. `src/sources/market.ts`: `fetchPastPrices(date)`, `fetchCosts(month)`. `src/analytics/similar.ts`: `groupOf(scheme)`, `median`, `BENCHMARKS`. `src/services/market.ts`: `updateMarket`. `src/db/market.ts`. Hook into `refresh` and the Data page.
2. `src/services/fundFacts.ts`: `loadFacts` and pure `buildFacts` -> `FundFacts[]`.
3. `src/agent/checks.ts`: `checkVerdicts(verdicts, facts)`, `checkAnswer(answer, facts)` -> problems as text.
4. `src/agent/{tools,expert}.ts`: `reviewFunds`, `askExpert`. `src/db/reviews.ts`.
5. `/expert` page, Verdict column on Portfolio, menu link, README.

## Review Focus

- A number that is real but belongs to another fund or metric.
- A fund bought after the last review, or sold since.
- Similar-fund data older than the fund's own prices.
- Gemini busy, over its limit, or without a key: the last review must stay on screen.
- Personal details typed into the question box.

## Change during the build: streaming and generative UI

Asked for by the user while stage 4 was being built. It replaces the agent class and the two server actions.

- `streamText` with tools runs the loop. Routes under `/api/expert/` stream to `useChat`.
- Each tool result is a component (`Lookups.tsx`). Tool results are shown at once, because they are our own data.
- Verdicts arrive one by one through `elementStream`. Each is checked before it is sent. The model's unchecked text never leaves the server.
- At most two corrections. Each names the fund and the true comparison.
- The routes refuse requests from other websites, which server actions do by themselves.

## Change after the review: code writes the sentences

The review showed that checking free text with patterns lets false sentences through ("costs the most") and refuses true ones. Now the model returns choices, and `checks.ts` writes the text. Small gaps count as "about the same": 0.5 points a year for returns, 0.1 for cost. The model may add one note without claims, shown as unchecked.
