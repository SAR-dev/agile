# syntax=docker/dockerfile:1
# Pinned by digest (Dependabot proposes bumps): the tag alone would drift.
FROM node:26-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# Production-only modules for the runner: prune devDependencies (typescript,
# vitest, playwright, ...) so the shipped image does not carry the toolchain.
FROM deps AS prod-deps
RUN pnpm prune --prod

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
# Single node_modules in the image: the pruned production install below
# replaces the standalone tracer's copy (same lockfile, so server and
# worker/cli/migrate entrypoints share one tree with no duplicated layers).
RUN rm -rf node_modules
COPY --from=prod-deps --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --chown=nextjs:nodejs migrate.js worker.js cli.js ./
# import.js is a build artifact (gitignored), so it comes from the builder.
COPY --from=builder --chown=nextjs:nodejs /app/import.js ./import.js
COPY --chown=nextjs:nodejs db/migrations ./db/migrations
# Deployment bundle: the Compose/Caddy/env files and operator scripts an
# install needs, shipped inside the image so a server can run from the
# published image alone, without a checkout of this repository. Extract with:
#   docker run --rm --user root -v "$PWD:/out" <image> cp -rp /deploy/. /out/
COPY --chown=nextjs:nodejs docker/docker-compose.yml docker/Caddyfile docker/dev-host-ports.yml /deploy/docker/
COPY --chown=nextjs:nodejs .env.example /deploy/.env.example
COPY --chown=nextjs:nodejs scripts/dev-up.sh scripts/quickstart.sh scripts/backup.sh scripts/backup-rustfs.sh scripts/restore.sh /deploy/scripts/
COPY --chown=nextjs:nodejs docker/deploy-readme.md /deploy/README.md

USER nextjs
EXPOSE 4000
CMD ["node", "server.js"]
