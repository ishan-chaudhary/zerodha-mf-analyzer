# Stage 1: Upload and Portfolio Table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upload a Zerodha holdings file, match every fund to its official ID, confirm a preview, and see the portfolio.

**Architecture:** Next.js App Router. Server components read MongoDB directly; server actions handle upload and confirm. Gemini only maps column names to fields, using made-up sample rows; code reads every real number.

**Tech Stack:** Next.js 16.5, React 19, TypeScript (version chosen by create-next-app), Tailwind 4, `ai` 7.1, `@ai-sdk/google` 4.0, zod 4, `mongodb` 8, papaparse 5, exceljs 4, vitest 5, mongodb-memory-server 12.

**Spec:** `docs/superpowers/specs/2026-12-30-mutual-fund-tracker-design.md`

**Later plans:** 2 weekly refresh and growth, 3 stock lists and overlap, 4 the expert, 5 purchase history. Each is written when the stage before it works.

## Global Constraints

- Node 22.24.0 or newer (required by `mongodb` 8). Package manager: pnpm.
- Model: `gemini-4-hydrogen` through `@ai-sdk/google`, never the AI Gateway. Key: `GOOGLE_GENERATIVE_AI_API_KEY`.
- Gemini never receives real rows, rupee amounts, units, client ID or PAN.
- MongoDB listens on `127.0.0.1` only. Default `MONGODB_URI`: `mongodb://127.0.0.1:27017/personal-finance`.
- `.env*` (except `.env.example`), `data/`, `*.csv` and `*.xlsx` are git-ignored, except `tests/fixtures/**`.
- Fixtures use invented amounts. Never copy the owner's real file into the project.
- Tests never call live sites or Gemini.
- Dark theme only, following look B: colours and type from the spec's "Look" section, layout from `docs/superpowers/designs/look-b/`. Define the colours once as Tailwind theme variables in `src/app/globals.css`; never write hex values in components.
- Database, API key and Gemini modules start with `import 'server-only'`.
- **AI SDK code gets verbose teaching comments** for an experienced frontend developer new to the SDK. Finance formulas get a plain-words explanation and a worked example. Ordinary React code gets few comments.

## Review Focus

1. A file uploaded days after export, so its prices differ from AMFI's: funds still match by name (Task 4).
2. Excel files with title or client ID rows above the header: the header is found and those rows never reach Gemini (Tasks 2 and 3).
3. Indian number formats such as `1,43,000.50`, and blank or `-` cells: parsed correctly or rejected by row, never silently zero (Task 2).
4. A fund that was sold and is absent from the newer upload: it disappears from the portfolio but stays in the old snapshot (Task 5).
5. Gemini unavailable: a known file format still imports, and a new one gives a clear message (Task 6).

## File Structure

```
src/
  agent/model.ts                  the one place the model is chosen
  importers/readSheet.ts          CSV/XLSX -> headers and rows
  importers/numbers.ts            text -> number
  importers/mapColumns.ts         AI SDK: which column means what
  importers/holdings.ts           mapped rows -> checked holdings
  sources/amfi.ts                 download and parse AMFI's list
  importers/matchFunds.ts         holdings -> official fund IDs
  analytics/portfolio.ts          totals and gains
  db/client.ts, db/snapshots.ts, db/columnMappings.ts, db/schemes.ts
  services/importHoldings.ts      preview and confirm, joins the parts above
  app/globals.css                 look B colours
  app/layout.tsx                  fonts and side menu
  app/page.tsx                    portfolio (server component)
  app/data/page.tsx               data page (server component)
  app/data/actions.ts             server actions
  app/data/UploadForm.tsx         client component
tests/                            mirrors src/, plus fixtures/ and stubs/
```

---

### Task 1: Project setup

**Files:** Create the Next.js project in the current folder, `vitest.config.ts`, `tests/stubs/server-only.ts`, `.env.example`, `README.md`; modify `.gitignore`.

**Interfaces:** Produces scripts `pnpm dev`, `pnpm test` (`vitest run`), `pnpm typecheck` (`tsc --noEmit`); import alias `@/*` for `src/*`.

- [ ] **Step 1: Install a newer Node** with `nvm install 22 && nvm use 22`. `node -v` must print v22.24.0 or newer. Write `22` to `.nvmrc`.
- [ ] **Step 2: Install MongoDB**

```bash
brew tap mongodb/brew
brew install mongodb-community mongosh
brew services start mongodb-community
```

Run `mongosh --quiet --eval 'db.runCommand({ping:1}).ok'`. Expected: `1`. Check that `bindIp` in `$(brew --prefix)/etc/mongod.conf` lists only local addresses.

- [ ] **Step 3: Scaffold**

```bash
pnpm create next-app@16.5.3 . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm
pnpm add ai @ai-sdk/google zod mongodb papaparse exceljs server-only
pnpm add -D vitest mongodb-memory-server @types/papaparse
```

If the tool refuses because `docs/` exists, scaffold in the scratchpad and copy the files in; do not move or delete `docs/`.

- [ ] **Step 4: Configure.** Vitest uses the node environment and aliases `@` to `src` and `server-only` to an empty stub, because the real package throws outside Next.js. `.env.example` holds both variable names with an empty key. Add the ignore rules from Global Constraints. The README covers setup, getting a key from https://aistudio.google.com/apikey, and the scripts.
- [ ] **Step 5: Verify.** `pnpm typecheck && pnpm vitest run --passWithNoTests && pnpm build` exits 0.
- [ ] **Step 6: Commit.** Run `git init` if the scaffold did not. Check `git status --short` shows no env or data files, then commit "set up project".

---

### Task 2: Read the file and its numbers

**Files:** Create `src/importers/readSheet.ts`, `src/importers/numbers.ts`, `tests/fixtures/holdings.csv`. Test: `tests/importers/readSheet.test.ts`, `tests/importers/numbers.test.ts`.

**Interfaces, produces:**

```ts
export type Sheet = { headers: string[]; rows: string[][] };
export class ImportError extends Error {}          // message is shown to the user
export async function readSheet(name: string, bytes: Uint8Array): Promise<Sheet>;
export function parseNumber(text: string): number | null;
```

The fixture uses Zerodha's exact header line, including the empty last column, with invented amounts:

```
"Instrument","Qty.","Avg. cost","LTP","Invested","Cur. val","P&L","Net chg.","Day chg.",""
"Parag Parikh Flexi Cap Fund",100,50.00,95.6164,5000,9561.64,4561.64,91.23,-0.44,""
"Tata ELSS  Tax Saver Fund",200,40.00,54.7833,8000,10956.66,2956.66,36.96,-0.36,""
"SBI Gold Fund",10,20.00,37.8677,200,378.68,178.68,89.34,0.47,""
```

- [ ] **Step 1: Write failing tests**

```ts
test.each([['1,43,000.50', 143000.5], ['₹ 95.61', 95.61], ['-0.44', -0.44],
  ['(12.5)', -12.5], ['', null], ['-', null], ['abc', null]])('%s', (t, n) =>
  expect(parseNumber(t)).toBe(n));

test('csv: drops the empty column and trailing blank rows', async () => {
  const s = await readSheet('holdings.csv', fixture);
  expect(s.headers).toEqual(['Instrument','Qty.','Avg. cost','LTP','Invested','Cur. val','P&L','Net chg.','Day chg.']);
  expect(s.rows).toHaveLength(3);
});
test('xlsx: skips title rows above the header', async () => {
  // build with exceljs: ['Client ID','AB1234'], [], then header and rows
  expect(s.headers[0]).toBe('Instrument');
  expect(JSON.stringify(s)).not.toContain('AB1234');
});
test('xlsx: picks the sheet whose name contains "mutual" when there are several', ...);
// expects s.rows[0][0] to be the fund on that sheet
test('rejects other types and files with no table', async () => {
  await expect(readSheet('a.pdf', bytes)).rejects.toThrow('Upload a CSV or XLSX file.');
  await expect(readSheet('a.csv', empty)).rejects.toThrow('No holdings table found in this file.');
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/importers`. Expected: FAIL, modules missing.
- [ ] **Step 3: Implement.** The header row is the first row with at least 4 non-empty cells, none numeric, directly followed by a row containing at least 2 numeric cells. Trim cells, and drop columns whose header is empty.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** "read holdings files".

---

### Task 3: Ask Gemini what the columns mean

This is the project's first AI SDK code, so its comments matter as much as its behaviour.

**Files:** Create `src/agent/model.ts`, `src/importers/mapColumns.ts`, `src/importers/holdings.ts`. Test: `tests/importers/mapColumns.test.ts`, `tests/importers/holdings.test.ts`.

**Interfaces:**
- Consumes: `Sheet`, `ImportError`, `parseNumber`.
- Produces:

```ts
// agent/model.ts
export const model: LanguageModel;                 // google('gemini-4-hydrogen')
// mapColumns.ts
export const columnMappingSchema;                  // zod; every field below is a header name
export type ColumnMapping = { fundName: string; quantity: string; averageCost: string;
  lastPrice: string; currentValue: string; investedValue: string | null; isin: string | null };
export function makeSampleRows(sheet: Sheet): string[][];   // 3 invented rows
export async function mapColumns(sheet: Sheet, llm?: LanguageModel): Promise<ColumnMapping>;
// holdings.ts
export type Holding = { fundName: string; isin: string | null; quantity: number;
  averageCost: number; lastPrice: number; investedValue: number; currentValue: number };
export function toHoldings(sheet: Sheet, mapping: ColumnMapping): Holding[];
```

- [ ] **Step 1: Write failing tests** using `MockLanguageModelV4` from `ai/test`

```ts
test('returns the mapping', async () =>
  expect(await mapColumns(sheet, mockReturning(good))).toEqual(good));
test('never sends real data', async () => {
  await mapColumns(sheet, mock);
  const sent = JSON.stringify(mock.doGenerateCalls[0].prompt);
  expect(sent).toContain('Avg. cost');
  for (const cell of sheet.rows.flat()) if (cell.length > 2) expect(sent).not.toContain(cell);
});
test('rejects a column that is not in the file', async () =>
  await expect(mapColumns(sheet, mockReturning({ ...good, quantity: 'Units' }))).rejects.toThrow(ImportError));
test('explains when Gemini fails', async () =>
  await expect(mapColumns(sheet, throwingMock)).rejects.toThrow(
    'Gemini could not be reached to read this new file format. Try again in a few minutes.'));

test('reads holdings', () => expect(toHoldings(sheet, good)[0]).toEqual({
  fundName: 'Parag Parikh Flexi Cap Fund', isin: null, quantity: 100, averageCost: 50,
  lastPrice: 95.6164, investedValue: 5000, currentValue: 9561.64 }));
test('rejects swapped columns', () => expect(() =>
  toHoldings(sheet, { ...good, lastPrice: 'Avg. cost' })).toThrow('do not add up'));
test('names the row with a missing number', () =>
  expect(() => toHoldings(withBlankQty, good)).toThrow('Tata ELSS  Tax Saver Fund'));
```

- [ ] **Step 2: Run** `pnpm vitest run tests/importers`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement `model.ts` and `mapColumns.ts`.** Call `generateText` with `output: Output.object({ schema: columnMappingSchema })`. Put the rules in `system` and the headers and sample rows in `prompt`. Sample rows keep each column's kind only: text becomes `Example 1`, and numbers become invented values that do not appear in the sheet. After the call, check that each returned name exists in `headers`.

Comments must explain, at first use:
  - what a provider and a model object are, and why the Google provider is used directly
  - what `generateText` does and returns, and when `streamText` would suit better
  - `system` compared with `prompt`
  - what `Output.object` does, how the zod schema reaches the model, and how `.describe()` acts as instructions for each field
  - why a valid shape can still hold a wrong answer, hence our own check
  - `NoObjectGeneratedError` and `NoOutputGeneratedError`, and that reading `output` can itself throw
  - why there are no tools here, and that the expert in stage 4 will use them
  - how passing in `llm` lets tests use a mock model

- [ ] **Step 4: Implement `holdings.ts`.** Check `quantity x lastPrice` against `currentValue` with tolerance `quantity x 0.005 + 1`, because displayed prices are rounded. Without an invested column, use `quantity x averageCost`. Explain the tolerance with a worked example.
- [ ] **Step 5: Run again.** Expected: PASS.
- [ ] **Step 6: Commit** "map columns with Gemini".

---

### Task 4: Match funds to official IDs

**Files:** Create `src/sources/amfi.ts`, `src/importers/matchFunds.ts`, `tests/fixtures/navall.txt`. Test: `tests/sources/amfi.test.ts`, `tests/importers/matchFunds.test.ts`.

**Interfaces, produces:**

```ts
export type Scheme = { schemeCode: string; isin: string; name: string; plan: 'direct' | 'regular' | 'other';
  option: string; isGrowth: boolean; category: string; fundHouse: string; nav: number; navDate: string }; // YYYY-MM-DD
export function parseNavAll(text: string): Scheme[];
export async function fetchSchemes(fetcher?: typeof fetch): Promise<Scheme[]>;
export type Match = { status: 'matched'; scheme: Scheme } | { status: 'choose'; candidates: Scheme[] };
export function matchFund(h: Holding, schemes: Scheme[]): Match;
```

URL: `https://portal.amfiindia.com/spages/NAVAll.txt`. Rows have 8 fields separated by `;`: code, growth ISIN, reinvestment ISIN, name, plan, option, NAV, date (`29-Dec-2026`). Category lines look like `Open Ended Schemes(Equity Scheme - Flexi Cap Fund)`; other text lines are fund house names. The fixture holds the public rows for Parag Parikh Flexi Cap (Direct Growth 122639, Direct IDCW 153964 with ISIN `-`, both at 95.6164, and Regular Growth), Tata ELSS (132756), and the two `Axis Children's Fund` Direct Growth rows (135762 at 31.3614, 135764 at 31.9612).

- [ ] **Step 1: Write failing tests**

```ts
test('parses id, category and date', () => expect(parseNavAll(text)).toContainEqual(expect.objectContaining({
  schemeCode: '122639', isin: 'INF879O01027', plan: 'direct', isGrowth: true, nav: 95.6164, navDate: '2026-12-29' })));
test('throws when the reply is not the list', async () =>
  await expect(fetchSchemes(async () => new Response('<html>'))).rejects.toThrow('AMFI'));
test('same price in two plans: picks Direct Growth', ...);        // scheme 122639
test('ignores spacing and punctuation', ...);                      // 'Tata ELSS  Tax Saver Fund' -> 132756
test('price 3% away still matches by name', ...);                  // 122639
test('price 40% away asks the user', ...);                         // status 'choose'
test('two plans share a name: exact price decides', ...);          // 31.9612 -> 135764
test('two plans share a name, no exact price: asks the user', ...);// 'choose', 2 candidates
test('unknown name: offers up to 5 closest names', ...);           // 'choose'
```

- [ ] **Step 2: Run** `pnpm vitest run tests/sources tests/importers`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** If the holding has an ISIN, match on that alone. Otherwise lower-case names, keep only letters and digits as words, and compare with Direct Growth schemes. One name match within 5% of the price is a match. With several, choose the only one within 0.006 of the price. Everything else is `choose`; rank unknown names by shared words. `fetchSchemes` throws if fewer than 1,000 rows parse.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** "match funds to AMFI schemes".

---

### Task 5: Storage and portfolio totals

**Files:** Create `src/db/client.ts`, `src/db/snapshots.ts`, `src/db/columnMappings.ts`, `src/db/schemes.ts`, `src/analytics/portfolio.ts`. Test: `tests/db/*.test.ts`, `tests/analytics/portfolio.test.ts`.

**Interfaces, produces:**

```ts
export async function getDb(): Promise<Db>;        // one shared client, surviving dev reloads
export type SnapshotHolding = Holding & { isin: string; schemeCode: string; category: string; fundHouse: string };
export type Snapshot = { id: string; asOf: string; uploadedAt: Date; fileHash: string; holdings: SnapshotHolding[] };
export async function saveSnapshot(db: Db, s: Omit<Snapshot, 'id' | 'uploadedAt'>): Promise<{ id: string; alreadySaved: boolean }>;
export async function latestSnapshot(db: Db): Promise<Snapshot | null>;
export async function getMapping(db: Db, headers: string[]): Promise<ColumnMapping | null>;
export async function saveMapping(db: Db, headers: string[], m: ColumnMapping): Promise<void>;
export async function getSchemes(db: Db, load?: () => Promise<Scheme[]>): Promise<Scheme[]>;
export type PortfolioSummary = { invested: number; current: number; gain: number; gainPercent: number | null };
export function summarise(holdings: Pick<Holding, 'investedValue' | 'currentValue'>[]): PortfolioSummary;
```

- [ ] **Step 1: Write failing tests** with mongodb-memory-server

```ts
test('a newer upload hides a sold fund but keeps the old snapshot', ...); // latest has 1 holding; collection has 2 snapshots
test('the same file on the same date is saved once', ...);   // second call: alreadySaved true, count 1
test('an older date uploaded later does not become latest', ...);
test('mapping is found again for the same headers only', ...);
test('schemes: reuses a copy under 24 hours old', ...);      // load called once for two calls
test('schemes: keeps the old copy when loading fails', ...); // resolves to the old list
test('summarise', () => expect(summarise([{ investedValue: 5000, currentValue: 9561.64 },
  { investedValue: 8000, currentValue: 10956.66 }])).toEqual({ invested: 13000, current: 20518.3, gain: 7518.3, gainPercent: 57.83 }));
test('empty portfolio has no percentage', () => expect(summarise([]).gainPercent).toBeNull());
```

- [ ] **Step 2: Run** `pnpm vitest run tests/db tests/analytics`. Expected: FAIL. The first run downloads a MongoDB binary.
- [ ] **Step 3: Implement.** Latest means highest `asOf`, then `uploadedAt`. A unique index on `fileHash` plus `asOf` prevents duplicates. Round summary results to 2 decimals.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** "store snapshots and compute totals".

---

### Task 6: Upload, preview and confirm

**Files:** Create `src/services/importHoldings.ts`, `src/app/data/page.tsx`, `src/app/data/actions.ts`, `src/app/data/UploadForm.tsx`; modify `src/app/layout.tsx`, `src/app/globals.css`. Test: `tests/services/importHoldings.test.ts`.

**Interfaces, produces:**

```ts
export type Deps = { db: Db; llm?: LanguageModel; loadSchemes?: () => Promise<Scheme[]> };
export type Preview = { fileHash: string; mapping: ColumnMapping; rows: { holding: Holding; match: Match }[]; summary: PortfolioSummary };
export async function previewImport(file: { name: string; bytes: Uint8Array }, deps: Deps): Promise<Preview>;
export const confirmSchema; // zod: { asOf, fileHash, rows: { holding, schemeCode }[] }
export async function confirmImport(input: z.infer<typeof confirmSchema>, deps: Deps): Promise<{ id: string; alreadySaved: boolean }>;
// actions.ts
export type ActionResult<T> = { ok: true; data: T } | { ok: false; message: string };
```

- [ ] **Step 1: Write failing tests**

```ts
test('previews without saving a snapshot', ...);              // 3 rows, latestSnapshot is null
test('known format imports while Gemini is down', ...);       // second preview uses throwingMock and succeeds
test('new format while Gemini is down gives the message', ...); // the Task 3 message
test('a mapping that fails the arithmetic check is not remembered', ...); // getMapping is null
test('confirm rejects an unknown scheme code', ...);          // throws ImportError, nothing saved
test('confirm rejects a future date', ...);                   // 'The date cannot be in the future.'
test('confirm saves official id and category', ...);          // holdings[0].isin 'INF879O01027'
```

- [ ] **Step 2: Run** `pnpm vitest run tests/services`. Expected: FAIL.
- [ ] **Step 3: Implement the service.** Save a mapping only after `toHoldings` accepts it. Confirm looks up each scheme again on the server and never trusts names or IDs from the browser.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Build the screen.** Server actions limit files to 2 MB, return `ActionResult`, show `ImportError` messages as they are, and turn anything else into "Something went wrong. Nothing was saved." Successful confirm calls `revalidatePath('/')`. `UploadForm` shows file picker, then a preview table with fund, matched plan, units, invested and current value. Rows marked `choose` show a dropdown, and Confirm stays disabled until each has a choice. An "As of" date defaults to today. Follow `Data.html`, with only its Zerodha holdings panel. The side menu shows Portfolio, Data and the holdings date only; later stages add the rest.
- [ ] **Step 6: Commit** "upload and confirm holdings".

---

### Task 7: Portfolio page and real check

**Files:** Modify `src/app/page.tsx`; create `src/app/format.ts`. Test: `tests/app/format.test.ts`.

**Interfaces, produces:** `formatRupees(n: number): string`, `formatPercent(n: number | null): string`.

- [ ] **Step 1: Write failing tests**

```ts
expect(formatRupees(1435154.58)).toBe('₹14,35,155');
expect(formatPercent(27.97)).toBe('+27.97%');
expect(formatPercent(-0.5)).toBe('-0.50%');
expect(formatPercent(null)).toBe('n/a');
```

- [ ] **Step 2: Run, implement with `Intl.NumberFormat('en-IN')`, and run again.** Expected: FAIL, then PASS.
- [ ] **Step 3: Build the page** as an async server component, rendered on each request. Follow `Portfolio.html`: a strip with worth now, invested, gain and gain %, then a compact table of fund with its category, units, average cost, price, invested, worth, share with its small bar, and gain %, sorted by worth. Show "As of <date>". With no upload, show "No holdings yet" and a link to `/data`. If MongoDB is unreachable, say so and give the start command. Leave out yearly return, 3 years, 5 years, verdict, the growth chart and "Needs a look" until their stages.
- [ ] **Step 4: Run everything.** `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm build` all exit 0.
- [ ] **Step 5: Check in the browser with the fixture** using a separate database, `personal-finance-dev`: upload, preview, confirm, portfolio. Compare both screens with the mockups at 1280 px and 390 px wide. Totals must read invested ₹13,200, worth ₹20,897 and gain +58.31%. This needs the owner's Gemini key in `.env.local`, which they add themselves.
- [ ] **Step 6: Owner's check.** The owner uploads their real file. Expected: 13 funds, all matched, and totals equal to the sum of the file's Invested and Cur. val columns.
- [ ] **Step 7: Commit** "show portfolio".
