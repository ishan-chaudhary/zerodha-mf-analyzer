# syntax=docker/dockerfile:1

# 1. Build the app.
FROM node:22.24.0-slim AS build
WORKDIR /app
RUN npm install --global pnpm@12.31.0

# Packages come first, so that Docker reuses this step until they change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN BUILD_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1 pnpm build

# 2. Keep only what is needed to run it.
FROM node:22.24.0-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static

USER node
EXPOSE 3000
CMD ["node", "server.js"]
