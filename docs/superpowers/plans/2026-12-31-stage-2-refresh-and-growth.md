# Stage 2: Refresh, returns and growth. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep fund prices up to date, and show returns, risk and how the portfolio's worth changes over time.

**Architecture:** A refresh service downloads public data for the funds held and stores it per fund. Pure functions work out returns, risk and growth from stored prices. Pages read stored data only and never call another site.

**Tech Stack:** As stage 1, plus `tsx` (dev) to run the refresh outside Next.js. The chart is our own SVG component.

**Spec:** `docs/superpowers/specs/2026-12-30-mutual-fund-tracker-design.md`

## Global Constraints

- Never replace good data with an empty or failed result. An empty reply is a failure and is retried.
- One source or fund failing does not stop the others.
- Requests go out one at a time per site, with a pause between them.
- Only scheme codes and ISINs are sent out. Never units, amounts or names.
- Every shown price has a date. Missing or too-young data shows "n/a", never 0.
- No AI in this stage. Formulas get a plain-words comment with a worked example.
- Automated tests never call live sites. Look B colours only.

## What the sources really send (checked 2026-12-31)

- `https://api.mfapi.in/mf/{code}`: `{ meta, data: [{ date: "24-12-2026", nav: "95.64310" }] }`, newest first. It was 5 days behind AMFI, so AMFI's price is merged in as the newest point.
- `https://mf.captnemo.in/kuvera/{isin}`: one object or an array of one. `expense_ratio: "0.68"` (%), `expense_ratio_date`, `aum: 1615620` (₹ million, so ÷ 10 is crore), `returns.year_3`. 404 for an unknown ISIN.

## Review Focus

1. A refresh where one site is down: other data still updates and old prices stay (Task 2).
2. A fund younger than 3 or 5 years: "n/a", not a made-up return (Task 1).
3. A dividend (IDCW) plan: its price drops at each payout, so returns from price are wrong and must not be shown (Tasks 1, 3).
4. An upload newer than the stored prices: the file's price wins until a newer one arrives (Task 1). The file's price is from the last weekday before the upload at best, so a published price from that day or later is used instead.
5. Only one upload, made today: the chart says growth starts now instead of drawing a dot (Task 3).

---

### Task 1: Calculations

**Files:** Create `src/analytics/returns.ts`, `src/analytics/growth.ts`. Test: `tests/analytics/{returns,growth}.test.ts`.

```ts
export type Price = { date: string; nav: number };                       // oldest first
export function yearlyReturn(prices: Price[], years: number): number | null;   // %, 2 decimals
export function volatility(prices: Price[], years?: number): number | null;    // % a year, needs 1 year
export function largestFall(prices: Price[], years?: number): number | null;   // negative %
export function valueHoldings(snapshot, pricesByCode): { holdings: ValuedHolding[]; pricesFrom: string };
export function growth(snapshots, pricesByCode): { date: string; invested: number; worth: number }[];
```

- [ ] Tests first: 100 → 121 over 2 years is 10%; too young is null; start price up to 10 days before the target date is accepted, older is null; steady prices have 0 volatility; 100, 120, 90, 130 falls -25%; file price used until a newer one exists; growth switches holdings at each upload.
- [ ] Implement, run, commit "calculate returns and growth".

### Task 2: Sources, storage and refresh

**Files:** Create `src/sources/{http,priceHistory,fundDetails}.ts`, `src/db/fundData.ts`, `src/services/refresh.ts`, `scripts/refresh.ts`; modify `src/db/schemes.ts`, `package.json`. Test: `tests/sources/*.test.ts`, `tests/db/fundData.test.ts`, `tests/services/refresh.test.ts`.

```ts
export async function fetchPriceHistory(schemeCode: string, fetcher?): Promise<Price[]>;
export type FundDetails = { expenseRatio: number | null; expenseRatioDate: string | null; sizeCrore: number | null };
export async function fetchFundDetails(isin: string, fetcher?): Promise<FundDetails | null>; // null: not listed
export async function addPrices(db, schemeCode, prices): Promise<void>;   // merges by date, never removes
export async function refresh(deps): Promise<RefreshRun>;                 // { finishedAt, problems: { source, fund, message }[] }
```

- [ ] Tests first, including: retry then succeed; empty list is an error; merging keeps old dates; one failure leaves the rest updated and is recorded.
- [ ] Implement, run, commit "refresh fund data".
- [ ] `pnpm refresh` runs the same service outside Next.js.

### Task 3: Screens

**Files:** Create `src/app/LineChart.tsx`, `src/app/funds/[code]/page.tsx`, `src/app/data/{RefreshButton,FundData}.tsx`; modify `src/app/{page,layout,loadPortfolio}.tsx`, `src/app/data/{page,actions}`.

- [ ] Portfolio: worth uses the newest price; growth chart (Worth, Invested) with a hover line and a table for screen readers; fund table per mockup with 3 and 5 years; fund names link to details.
- [ ] Fund page: units, average cost, price and date, returns for 1, 3 and 5 years, volatility, largest fall, cost, size, and a 5-year price chart.
- [ ] Data: "Refresh now", last refresh, and a Fund data table with source, funds covered, as of and status.
- [ ] Menu shows the price date. Commit "show growth and returns".

### Task 4: Check

- [ ] test, typecheck, lint, build all exit 0. Browser check at 1280 and 390 px with invented holdings on a temporary database.
- [ ] Compare our 3 and 5-year returns with the published ones for a sample fund.
- [ ] Fresh review, one fix pass.

## Left for later

Comparison with similar funds and a benchmark needs prices for whole categories. It moves to stage 4, where the expert uses it. Yearly return (XIRR) needs purchase dates (stage 5).
