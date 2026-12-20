# Khelghar game server (Colyseus). Build from the repo root:
#   docker build -f apps/game-server/Dockerfile -t khelghar-game-server .
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

FROM base AS deps
COPY . .
# Production dependencies only (tsx runs the TypeScript directly).
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter "@khelghar/game-server..."

FROM node:22-bookworm-slim AS runner
ENV NODE_ENV=production PORT=2567
WORKDIR /app
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app
COPY --from=deps --chown=app:app /app ./
USER app
WORKDIR /app/apps/game-server
EXPOSE 2567
CMD ["node_modules/.bin/tsx", "src/index.ts"]
