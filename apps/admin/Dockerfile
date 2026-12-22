# Khelghar admin app (Next.js). Build from the repo root:
#   docker build -f apps/admin/Dockerfile -t khelghar-admin .
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

FROM base AS deps
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@khelghar/admin..."

# Placeholder values so the build can load the auth config; real ones come at runtime.
FROM deps AS build
RUN BETTER_AUTH_SECRET=build-only-placeholder-secret-0123456789 \
    DATABASE_URL=postgres://build:build@localhost:5432/build \
    pnpm --filter @khelghar/admin build

# Small runtime image: just the standalone server and static files.
FROM node:22-bookworm-slim AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
WORKDIR /app
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app
COPY --from=build --chown=app:app /app/apps/admin/.next/standalone ./
COPY --from=build --chown=app:app /app/apps/admin/.next/static ./apps/admin/.next/static
COPY --from=build --chown=app:app /app/apps/admin/public ./apps/admin/public
USER app
EXPOSE 3001
CMD ["node", "apps/admin/server.js"]
