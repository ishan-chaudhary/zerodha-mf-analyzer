# Mutual fund tracker: design

Date: 2026-12-30. Status: approved, with the code comments and Next.js notes added on request.

Items marked **(proposed)** are Claude's calls, not things you asked for. Change any of them.

## What it is and why

A personal web app, running on your own computer, that shows how your Zerodha mutual funds are doing, how much they overlap, and which ones deserve a second look. It exists to help you decide which funds to keep, drop or merge.

## Goals

1. Upload the Zerodha holdings file and see every fund in it.
2. Refresh public fund data weekly, automatically where possible.
3. Show how your own money has grown over time.
4. Show how much any two funds overlap.
5. Have an AI expert give a reasoned suggestion for each fund.
6. Make new data sources and features easy to add.

## Not in this version

- Buying, selling or connecting to your Zerodha account.
- Several users, logins or hosting online.
- Stocks, deposits or other assets.
- Tax calculations.

## What would make it a failure

- A wrong number shown with confidence.
- A suggestion with no evidence behind it.
- Old or missing data presented as current.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **A. Read fund house files with code** | Most reliable numbers; needs a small reader per fund house |
| B. Gemini reads the fund house files | Easier to add fund houses; can misread percentages, uses quota |
| C. Upload every fund's file by hand | Quickest to build; a monthly chore |

**Picked: A, with C as the fallback.** When a site blocks us, the app gives the exact link and accepts the file by upload. Gemini is also used to understand the Zerodha file.

Scraping Morningstar was considered and dropped: the Morningstar India terms forbid systematically copying and storing substantial parts of the site.

## Decided by you

- TypeScript throughout; Vercel AI SDK; Gemini Hydrogen, starting on the free tier.
- MongoDB running locally.
- Weekly refresh, with stored data used in between.
- Look B: dark, compact and full of numbers. There is no light theme.
- Paying for Gemini is acceptable if privacy needs it.
- Next.js, with server components where they help.
- Detailed teaching comments in all AI SDK code (see "Code comments").

## What the real holdings file showed

Checked against a real Zerodha export on 2026-12-30:

- It is a CSV with columns `Instrument, Qty., Avg. cost, LTP, Invested, Cur. val, P&L, Net chg., Day chg.` and an empty last column.
- It has **no fund ID (ISIN), no plan type and no purchase dates**.
- All 13 funds matched exactly one Direct Growth plan in AMFI's public price list, using name plus latest price.
- The 13 funds come from 10 fund houses. One is a debt fund and one is a gold fund, so stock overlap does not apply to those two.
- Four are ELSS funds, where each purchase is locked for three years. Without purchase dates the app cannot tell which units can be sold.

## Screens

```
+------------------------------------------------------------+
| Portfolio    Overlap    Expert    Data                      |
+------------------------------------------------------------+
| Invested      Worth now      Gain        Yearly return      |
|                                                            |
| [ growth chart: invested vs worth, over time ]             |
|                                                            |
| Fund              Worth   Gain %   3y    5y    Verdict      |
| Fund A            ...     ...      ...   ...   Keep         |
| Fund B            ...     ...      ...   ...   Review       |
+------------------------------------------------------------+
| Prices: 29 Dec     Stock lists: 30 Nov     1 needs file     |
+------------------------------------------------------------+
```

- **Portfolio**: totals, growth chart and fund table. Clicking a fund opens its details.
- **Overlap**: a grid of every pair of funds. Clicking a pair lists the shared stocks.
- **Expert**: a "Review my funds" button, the resulting verdicts, and a box for follow-up questions.
- **Data**: file uploads, the date of each piece of data, a "Refresh now" button, and any funds that need a file.

### Look

Chosen: look B. The approved mockups are in `docs/superpowers/designs/look-b/` and settle the layout and what each screen shows. They replace the sketch above where they differ. All names and figures in them are invented.

- **Layout**: a left side menu that also shows data dates and "needs a file". It moves to the top on narrow screens. Each screen opens with a strip of key numbers.
- **Type**: IBM Plex Sans, with IBM Plex Mono for the key numbers. Table figures line up in columns.
- **Colours**: background `#0F1316`, panels `#171C20`, lines `#2B343A`, text `#E8EDF0`, quieter text `#A3B0B9`, chart `#35A7BC`, main button `#7FDCEB` with `#0B2228` text.
- **Verdicts** (background, text): keep `#17352B` `#86DDB5`; watch `#3A3215` `#F2D26B`; review `#45260F` `#FFB585`; not enough data `#2A3238` `#C3CDD4`. Always an icon and a word, never colour alone.
- **Overlap grid**, low to high: `#1D2B31`, `#1F424C`, `#225B69`, `#267686`, `#7FDCEB`, with steps at 10, 20, 30 and 50%.

## How it works

### 1. Upload

1. Accept CSV and XLSX.
2. Gemini receives only the column names and a few rows of **made-up values** in the same format, and returns which column means what. It never receives the real rows. **(proposed)**
3. Remember the mapping. A file with the same columns skips Gemini.
4. Code reads the real numbers and checks that quantity x price equals current value, within rounding.
5. Match each fund to AMFI's list by name and latest price. If there is not exactly one match, ask you to choose.
6. Show a preview. Nothing is saved until you confirm.

Each upload is kept as a dated snapshot and never overwrites an earlier one.

### 2. Purchase history (optional) **(proposed)**

You can also upload your mutual fund transaction history. It unlocks the past growth chart, true yearly return (XIRR) and ELSS lock-in dates. The app works without it: growth starts from the first upload, and those fields say "needs purchase history".

Zerodha documents tradebook downloads of up to 365 days each, so several files must be accepted and duplicates ignored. **Not yet confirmed:** that the tradebook includes mutual funds, and its columns. If it does not, Coin's order history is the alternative. A real sample is needed before this part is built.

If transactions do not add up to the units held, show the difference and do not report XIRR for that fund.

### 3. Weekly refresh

A separate command that a scheduler runs weekly and the "Refresh now" button also triggers. **(proposed)**

| Data | Source | Checked |
|---|---|---|
| Fund list, IDs, categories, latest price | AMFI `NAVAll.txt` | All 13 funds found |
| Price history | mfapi.in | All 13 found, after retrying two that first came back empty |
| Expense ratio, volatility, turnover, size | mf.captnemo.in (unofficial) | 12 of 13; the UTI index fund is missing |
| Stock lists | Each fund house's website | See below |

Rules:

- Retry failures, and treat an empty reply as a failure. Never replace good data with an empty or failed result.
- One source failing does not stop the others.
- Store every item with its source and "as of" date.
- Make requests at a gentle pace. If a site refuses scripts, do not work around it: mark the fund "needs file".
- Check each stock list before saving: the weights must total roughly 100%, including cash and other holdings.

**Stock lists.** Files published by Parag Parikh and Nippon are linked directly on their pages. Tata and Zerodha pages link to spreadsheets, but the right portfolio files still have to be identified. The Axis, Bandhan, Mirae, Quant, SBI and UTI pages open but show no direct links, so each needs investigation. HDFC refused the script, so its three funds start on manual upload.

"Needs file" shows the fund, the month required, the exact page link and an upload box.

### 4. Calculations

All done in code, never by Gemini.

- **Returns**: 1, 3 and 5 years. Leave blank when the fund is too young.
- **Risk**: volatility and largest fall, from price history.
- **Overlap of two funds**: for each stock held by both, take the smaller of the two weights, then add them up. Match stocks by ISIN.
- **Portfolio exposure**: your largest stocks across all funds combined.
- **Similar funds**: Direct Growth plans in the same AMFI category; compare with the category median. **(proposed)**
- **Benchmark**: a low-cost index fund tracking a suitable index, because its price history is free. **(proposed)** Debt and gold funds get their own comparison.

### 5. The expert

An agent built with the Vercel AI SDK. It can only look up stored results, through these tools: list funds, get a fund's metrics, compare with similar funds, get overlap, and get data freshness.

For each fund it returns a fixed structure:

- verdict: **keep**, **watch**, **review**, or **not enough data**
- reasons, each naming the metric, value and date it relies on
- what could change the verdict

Rules in its prompt **(proposed)**:

- Judge on 3 and 5 years. One weak year alone is never a reason for "review".
- Funds under 3 years old get "watch" or "not enough data" for performance.
- Judge index funds on cost and how closely they follow the index, not on beating it.
- Compare debt and gold funds only with their own kind.
- Treat overlap of 50% or more as high, and discuss the pair together.
- For ELSS, mention the lock-in, and say when purchase dates are missing.
- Never state a number that did not come from a tool.

Code checks every number quoted against the stored data before anything is shown. A mismatch triggers one retry, then an error message. Verdicts are saved with their date so you can see how they change.

The screen states that these are automated observations, not professional financial advice.

## Privacy

- Holdings, amounts and history stay in the local database.
- Gemini receives fund names, percentages and public fund data. It never receives rupee amounts, units, client ID or PAN.
- On the free tier, Google may use that content to improve its products. Its pricing page says paid-tier content is not used that way. Switching means enabling billing, with no code change.
- MongoDB accepts connections only from this computer.
- API keys, the database and uploaded files are kept out of version control.

## Structure

One Next.js project with separate parts:

- `sources/`: one file per data source or fund house, all with the same shape
- `importers/`: Zerodha holdings, transactions and stock list files
- `analytics/`: pure calculations with no database or AI
- `agent/`: prompt, tools and model choice
- `db/`: database access
- `app/`: screens

A new fund house is one new file in `sources/`. A new expert ability is one new tool. The model is set in one place: `gemini-4-hydrogen` through the Google provider with a Google key, because Vercel's AI Gateway charges for it.

**Server and client.** Pages are server components that read stored data directly. Client components are used only for interaction: charts, upload forms and the expert's follow-up box. Database access, API keys and Gemini calls stay on the server.

## Code comments

The owner is an experienced frontend developer who is new to the AI SDK, and this project is also how they learn it.

- **AI SDK code** (`agent/` and the column mapping in `importers/`): comment generously. Open each file with what it does and where it sits in the flow. At first use, explain each SDK function, its important options, what it returns, and why it was chosen over the alternatives. Walk through the agent loop: when the model calls a tool, what is sent back, and what makes it stop.
- **Finance calculations**: explain the formula in plain words with a small worked example.
- **Ordinary React and Next.js code**: comment only what is not obvious.

## When things go wrong

- **Gemini is unavailable or over its limit**: everything except the expert and new file formats keeps working. Show the last saved verdicts with their date.
- **A source is down**: keep the old data and show its date.
- **A fund house changes its file layout**: reject the file and mark the fund "needs file".

## Testing

- Calculations: worked examples with known answers.
- Importers and sources: saved sample files with invented amounts, never your real holdings.
- Expert: fixed test portfolios, checking that verdicts follow the rules and quoted numbers match.
- Automated tests never call live sites or Gemini.

## Build order

1. Upload, fund matching and the portfolio table.
2. Weekly refresh, price history and growth chart.
3. Stock lists, the "needs file" fallback and overlap.
4. The expert.
5. Purchase history, once a real sample is available. It can move earlier.

Each step is usable on its own.

## Left to the builder

Chart and component libraries, database layout, the scheduler, and which index fund serves as each benchmark.
