# Personal finance

A private mutual fund tracker that runs on your own computer.

## Setup

1. Use Node 22.24 or newer: `nvm install 22 && nvm use`
2. Install and start MongoDB:
   - `brew tap mongodb/brew`
   - `brew trust --formula mongodb/brew/mongodb-community`
   - `brew install mongodb-community`
   - `brew services start mongodb-community`
3. `pnpm install`
4. Copy `.env.example` to `.env.local` and add a Gemini key from https://aistudio.google.com/apikey
5. `pnpm dev`, then open http://127.0.0.1:3000 (only this computer can reach it)

## Scripts

- `pnpm dev`: run the app
- `pnpm test`: run the tests (no internet or Gemini key needed after the first run, which downloads a test database)
- `pnpm typecheck`, `pnpm lint`, `pnpm build`: checks

The design and plans are in `docs/superpowers/`.
