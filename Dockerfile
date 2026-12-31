# One image, two commands: the app (default CMD) and the migration
# (`node scripts/migrate.mts`). Build with --build-arg REVISION=<git sha>.
#
# The base is pinned by its multi-arch index digest; Dependabot bumps it.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
WORKDIR /app

# corepack installs the pnpm that package.json's packageManager names.
FROM base AS pnpm
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && corepack install

FROM pnpm AS deps
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm build && rm -rf .next/cache

FROM pnpm AS prod-deps
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --prod --frozen-lockfile

FROM base AS runtime
ARG REVISION=unknown
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    APP_REVISION=$REVISION
LABEL org.opencontainers.image.source="https://github.com/dividedby/food-planner" \
      org.opencontainers.image.revision=$REVISION

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY package.json next.config.ts ./
COPY scripts/migrate.mts ./scripts/migrate.mts
COPY drizzle ./drizzle
# Compose mounts a tmpfs here (the root filesystem is read-only at runtime).
RUN mkdir -p .next/cache && chown node:node .next/cache

USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
