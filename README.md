# Personal finance

A private mutual fund tracker that runs on your own computer.

## Setup

1. Use Node 22.24 or newer: `nvm install 22 && nvm use`
2. Start MongoDB in Docker. `127.0.0.1:` keeps it private to this computer:

   ```bash
   docker run -d --name mongodb --restart unless-stopped -p 127.0.0.1:27017:27017 -v mongodb-data:/data/db mongodb/mongodb-community-server:latest
   ```

   If it is ever stopped, run `docker start mongodb`.
3. `pnpm install`
4. Copy `.env.example` to `.env.local` and add a Gemini key from https://aistudio.google.com/apikey
5. `pnpm dev`, then open http://127.0.0.1:3000 (only this computer can reach it)

## Scripts

- `pnpm dev`: run the app
- `pnpm refresh`: download fresh prices, fund details, stock lists and figures of similar funds, the same as "Refresh now" on the Data page
- `pnpm test`: run the tests (no internet or Gemini key needed after the first run, which downloads a test database)
- `pnpm typecheck`, `pnpm lint`, `pnpm build`: checks

## Stock lists

The Overlap page needs to know which shares each fund holds. Fund houses publish this once a month. "Refresh now" downloads it from the sites that allow it. For the others, such as HDFC and Bandhan, it has two ways:

- **With a free [BharatStock](https://bharatstockapi.com) key**, it downloads them from there. Put the key in `.env` or `.env.local` as `BHARATSTOCK_API_KEY`, restart `pnpm dev`, then refresh. The free plan allows 40 requests a day, and a refresh only asks for lists that are out of date. The code is in `src/sources/bharatStock.ts`.
- **Without a key, or when that fails**, the Data page links to the right page and takes the file you download.

To add a fund house, write its file in `src/sources/stockLists/` and list it in `index.ts` there.

The design and plans are in `docs/superpowers/`.

## Expert

The Expert page gives each fund a verdict (keep, watch, review or not enough data) and answers questions. Refresh on the Data page once first: that downloads the figures of similar funds.

How it works, in reading order:

- `src/services/fundFacts.ts` works out all figures. It leaves out rupee amounts, so Gemini never gets them.
- `src/agent/tools.ts` lets Gemini look those figures up.
- `src/agent/expert.ts` runs Gemini with `streamText`, and sends choices that don't fit the figures back.
- `src/agent/checks.ts` turns what Gemini picked (a verdict, or "the highest cost") into sentences. Code looks up and compares the figures, so Gemini can't get a number wrong.
- `src/app/api/expert/` streams the result to the browser.
- `src/app/expert/ReviewPanel.tsx` and `Lookups.tsx` turn the stream into components with `useChat`.

A review makes about 5 requests to Gemini. The free tier allows only so many a minute: if you hit the limit, wait a minute.

The verdicts are automated observations, not professional financial advice.
