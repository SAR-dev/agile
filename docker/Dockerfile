# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# LANDING_MODE=minimal (default) ships the minimal root page in the image instead of
# the full marketing page; LANDING_MODE=full keeps app/page.tsx as-is.
ARG LANDING_MODE=minimal
RUN if [ "$LANDING_MODE" = "minimal" ]; then \
      cp docker/landing/page.minimal.tsx app/page.tsx; \
    elif [ "$LANDING_MODE" != "full" ]; then \
      echo "LANDING_MODE must be minimal or full (got: $LANDING_MODE)" >&2; exit 1; \
    fi
# Release version (scripts/release.sh --version) stamped into the service worker so each
# release gets a new cache name and the browser installs the updated worker.
ARG APP_VERSION=dev
RUN v="$(printf '%s' "$APP_VERSION" | tr -c 'A-Za-z0-9._-' '-')" \
 && sed -i "s/__APP_VERSION__/${v}/" public/sw.js \
 && grep -q "const VERSION = \"${v}\"" public/sw.js
RUN pnpm build
# The importer shares TypeScript with the app but cli.js is plain CommonJS in the
# image, so bundle it into one import.js that cli.js can require.
RUN pnpm import:build

FROM base AS runner
ENV NODE_ENV=production PORT=4000
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json
# Standalone tracing omits modules used only by the plain-JS CLI/migrate/worker entrypoints.
COPY --from=deps --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --chown=nextjs:nodejs migrate.js worker.js cli.js ./
# import.js is a build artifact (gitignored), so it comes from the builder.
COPY --from=builder --chown=nextjs:nodejs /app/import.js ./import.js
COPY --chown=nextjs:nodejs db/migrations ./db/migrations

USER nextjs
EXPOSE 4000
CMD ["node", "server.js"]
