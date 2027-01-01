# Personal finance

A private mutual fund tracker that runs on your own computer. Upload your holdings file from Zerodha, and it shows how your funds are doing, how much they overlap, and what an AI expert makes of them.

It is built with Next.js, TypeScript, MongoDB, the Vercel AI SDK and Google Gemini.

> The expert's verdicts are automated observations, not professional financial advice.

## What it does

| Page | What you see |
| --- | --- |
| **Net worth** | Everything you own in one total, over time. A step-by-step form asks for the value of each source, such as a pension or a bank deposit, and you can add your own sources |
| **Zerodha MF portfolio** | What your funds are worth, your gain, and growth over time |
| **Overlap** | How much any two funds invest in the same stocks, and your largest stocks across all funds |
| **Expert** | A verdict for each fund (keep, watch, review or not enough data), and answers to your questions |
| **Data** | Where you upload files and download fresh data |

## Screenshots

These are the designs the app was built from, with invented figures. The finished app looks much the same, but has no yearly return for your whole portfolio, no "Needs a look" box, no purchase history upload and no automatic weekly refresh.

**Zerodha MF portfolio** (called Portfolio in the design)

![Portfolio page: totals, a growth chart and a table of funds with verdicts](docs/screenshots/portfolio.png)

**Overlap**

![Overlap page: a grid with the overlap of each pair of funds, and the stocks they share](docs/screenshots/overlap.png)

**Expert**

![Expert page: a verdict for each fund with the figures behind it, and a box for questions](docs/screenshots/expert.png)

**Data**

![Data page: file uploads and how recent each kind of data is](docs/screenshots/data.png)

## Start it with Docker

You need [Docker](https://docs.docker.com/get-docker/). It starts the app and its database.

1. Create your settings file:

   ```bash
   cp .env.example .env
   ```

2. Add your keys to `.env`:
   - `GOOGLE_GENERATIVE_AI_API_KEY`: free from [Google AI Studio](https://aistudio.google.com/apikey). The expert needs it, and so does reading a new kind of holdings file.
   - `BHARATSTOCK_API_KEY`: optional, free from [BharatStock](https://bharatstockapi.com). It gets the stock lists of fund houses that block downloads, such as HDFC and Bandhan.
3. Start it:

   ```bash
   docker compose up --build -d
   ```

4. Open http://127.0.0.1:3000. Only your own computer can reach it.

To stop it, run `docker compose down`. Your data is kept. **`docker compose down -v` deletes it.**

After changing `.env` or the code, run `docker compose up --build -d` again.

If port 3000 is taken, put `APP_PORT=3001` in `.env` and open that port instead.

## First steps in the app

1. On **Data**, upload your holdings file (CSV or XLSX) and confirm the funds it found.
2. Click **Refresh now**. This downloads prices, costs, stock lists and the figures of similar funds. Do it about once a week.
3. On **Expert**, click **Review my funds**. Do this again after a refresh: a review keeps the figures it was made with.

To track your net worth, open **Net worth**, add each place you keep money, then click **Update my net worth**. Do this about once a month.

## How it works

```
Your holdings file ──> importers ──> MongoDB <── sources <── AMFI, mfapi.in, mf.captnemo.in,
                                        │                    fund house websites, BharatStock
                                        ▼
                         analytics (returns, overlap, similar funds)
                                        │
                        ┌───────────────┴───────────────┐
                        ▼                               ▼
                      pages                     expert (Gemini)
```

| Folder | What is in it |
| --- | --- |
| `src/app/` | Pages, components and the two routes of the expert |
| `src/agent/` | The AI expert |
| `src/services/` | The steps of each job, such as a refresh or an import |
| `src/analytics/` | The calculations. No database or internet, so they are easy to test |
| `src/sources/` | One file for each website the app downloads from |
| `src/importers/` | Reading the files you upload |
| `src/db/` | Reading and writing MongoDB |

### The expert

Gemini decides what to look up and which figures matter. It never writes the figures or the sentences about them: code does that, so it can't get a number wrong. To follow the code, read these in order:

1. `src/services/fundFacts.ts` works out every figure the expert may use.
2. `src/agent/tools.ts` lets Gemini look them up.
3. `src/agent/expert.ts` runs Gemini with `streamText`. Its instructions are in `rules.ts`.
4. `src/agent/choices.ts` is what Gemini must hand in, such as "the highest cost of these funds".
5. `src/agent/verdict.ts` and `answer.ts` turn that into sentences. `judge.ts` has the rules for ahead, behind and each verdict.
6. `src/agent/corrections.ts` sends choices that don't fit the figures back to Gemini.
7. `src/app/expert/ReviewPanel.tsx` and `Lookups.tsx` show the stream as components with `useChat`.

A review makes about 5 requests to Gemini. If you hit the free limit, wait a minute.

### Stock lists

The Overlap page needs to know which shares each fund holds. Fund houses publish this once a month. A refresh gets it from:

1. the fund house's own website, where that allows downloads
2. BharatStock for the others, if you added a key. The free plan allows 40 requests a day, and a refresh only asks for lists that are out of date
3. you, if neither works: the Data page links to the right page and takes the file

To add a fund house, write its file in `src/sources/stockLists/` and list it in `index.ts` there.

## Privacy

- Your holdings and net worth stay on your computer. Net worth figures are never sent to Gemini or any website.
- Gemini gets fund names, percentages and public fund data, and the questions you type. To read a new kind of holdings file it gets the column names and a few invented rows. It never gets your units or rupee amounts.
- The data websites get only fund names and public fund codes.
- `.env`, `.csv` and `.xlsx` files are kept out of git and out of the Docker image.

## Working on the code

You need Node 22.24 or newer and [pnpm](https://pnpm.io).

1. Start a database. `127.0.0.1:` keeps it private to your computer:

   ```bash
   docker run -d --name mongodb --restart unless-stopped -p 127.0.0.1:27017:27017 -v mongodb-data:/data/db mongodb/mongodb-community-server:9.0.9-ubuntu2204
   ```

2. Run `pnpm install`, and create `.env` as above.
3. Run `pnpm dev`, then open http://127.0.0.1:3000.

This database is separate from the one `docker compose` uses, so holdings uploaded in one don't show up in the other.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the app and reloads it as you edit |
| `pnpm refresh` | The same as "Refresh now", without the app |
| `pnpm test` | Runs the tests. They need no keys. The first run downloads a test database |
| `pnpm typecheck`, `pnpm lint`, `pnpm build` | Other checks |

The original design and plans are in `docs/superpowers/`.
