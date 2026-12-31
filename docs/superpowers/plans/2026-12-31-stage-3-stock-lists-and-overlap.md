# Stage 3: stock lists and overlap

> Spec: `docs/superpowers/specs/2026-12-30-mutual-fund-tracker-design.md`. Mockups: `docs/superpowers/designs/look-b/` (Overlap, Data).

**Goal:** know which shares each fund holds, and show how much any two funds overlap.

**Constraints:** read files with code, never Gemini. Never replace good data with a failed or older file. Do not work around sites that refuse scripts. Weights must total 98 to 102%. Debt and gold funds are not compared.

## What the sites allow (checked 31 Dec 2026)

| Fund house | How |
|---|---|
| PPFAS, Tata, Zerodha | Links are in the page |
| Quant, SBI, Mirae, UTI | The page asks a public endpoint for the list; we ask the same |
| HDFC (403), Axis (access token), Bandhan (private encrypted service) | You upload the file |

## Tasks

1. **Read a file** (`importers/stockLists.ts`): `readBook(name, bytes)` for .xlsx and .zip; `findStockList(grids, fundName): StockList | null`, where `StockList = { asOf, stocks: { isin, name, weight }[] }`. Finds tables by an ISIN column and a "% of net assets" column. Handles fractions (0.05) and percents (5.0), several funds in one sheet, notes after the grand total, and futures that offset a stock.
2. **Find a file** (`sources/stockLists/`): one file per fund house, all `StockListSite = { fundHouse, page, fileHosts?, findFile? }`. No `findFile` means upload by hand.
3. **Store and refresh** (`services/stockLists.ts`, `services/refresh.ts`): `FundData.stockList`; `neededMonth(now)`; `fundsNeedingFile()`; `importStockLists()` for uploads. Fund houses are asked side by side.
4. **Overlap** (`analytics/overlap.ts`): `overlap(a, b)`, the smaller weight of each shared stock added up; `largestStocks(funds, total)`.
5. **Screens**: Overlap page, "needs a file" panel and table row on Data, dates in the menu.

## Review focus

- A changed layout, a half-empty file, a file for another fund or an older month must never replace a good list.
- A fund whose name is part of another fund's name.
- A site that is down must not stop the other sites or the rest of the refresh.
- Overlap when only some funds have a list: say what is missing.
