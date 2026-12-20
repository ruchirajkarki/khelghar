# Khelghar web (Next.js). Build from the repo root:
#   docker build -f apps/web/Dockerfile -t khelghar-web .
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

# Install only what the web app and its workspace packages need.
FROM base AS deps
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@khelghar/web..."

# Build the standalone server. Public URLs are baked into the browser code.
FROM deps AS build
ARG NEXT_PUBLIC_GAME_SERVER_URL=ws://localhost:2567
ARG NEXT_PUBLIC_LIVEKIT_URL=ws://localhost:7880
ENV NEXT_PUBLIC_GAME_SERVER_URL=$NEXT_PUBLIC_GAME_SERVER_URL \
    NEXT_PUBLIC_LIVEKIT_URL=$NEXT_PUBLIC_LIVEKIT_URL
# Placeholder values so the build can load the auth config; real ones come at runtime.
RUN BETTER_AUTH_SECRET=build-only-placeholder-secret-0123456789 \
    DATABASE_URL=postgres://build:build@localhost:5432/build \
    pnpm --filter @khelghar/web build

# Runs database migrations (used by the "migrate" service in docker-compose).
FROM deps AS migrate
WORKDIR /app/apps/web
CMD ["pnpm", "db:migrate"]

# Small runtime image: just the standalone server and static files.
FROM node:22-bookworm-slim AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app
COPY --from=build --chown=app:app /app/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=app:app /app/apps/web/public ./apps/web/public
USER app
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
