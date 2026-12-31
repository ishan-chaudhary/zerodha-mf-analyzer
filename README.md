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
- `pnpm refresh`: download fresh prices, fund details and stock lists, the same as "Refresh now" on the Data page
- `pnpm test`: run the tests (no internet or Gemini key needed after the first run, which downloads a test database)
- `pnpm typecheck`, `pnpm lint`, `pnpm build`: checks

## Stock lists

The Overlap page needs to know which shares each fund holds. Fund houses publish this once a month. "Refresh now" downloads it from the sites that allow it. For the others, the Data page links to the right page and takes the file you download.

To add a fund house, write its file in `src/sources/stockLists/` and list it in `index.ts` there.

The design and plans are in `docs/superpowers/`.
