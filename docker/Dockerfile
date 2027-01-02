# syntax=docker/dockerfile:1
# Pinned by digest (Dependabot proposes bumps): the tag alone would drift.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# pnpm applies these during install (see "patchedDependencies" in package.json).
COPY patches ./patches
RUN pnpm install --frozen-lockfile

# Production-only modules for the runner: prune devDependencies (typescript,
# vitest, playwright, ...) so the shipped image does not carry the toolchain.
FROM deps AS prod-deps
RUN pnpm prune --prod

FROM base AS builder
ENV NODE_OPTIONS=--max-old-space-size=4096
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Release version (scripts/release.sh --version). Stamped into the service worker so
# each release gets a new cache name and the browser installs the updated worker.
# Explicit RUN (not only the `prebuild` hook) so a changed arg always busts the cache.
ARG APP_VERSION=dev
RUN node scripts/stamp-sw.mjs --version "$APP_VERSION"
RUN pnpm build
# The importer shares TypeScript with the app but cli.js is plain CommonJS in the
# image, so bundle it into one import.js that cli.js can require.
RUN pnpm import:build
# Same for the video job, which worker.js requires.
RUN pnpm video:build

FROM base AS runner
ENV NODE_ENV=production PORT=4000
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# Tutorial screenshots live once in docs/screenshots (for GitHub Markdown) and
# are copied into public/ here so /docs/user-guide can serve them at /docs/screenshots.
COPY --from=builder --chown=nextjs:nodejs /app/docs/screenshots ./public/docs/screenshots
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json
# Single node_modules in the image: the pruned production install below
# replaces the standalone tracer's copy (same lockfile, so server and
# worker/cli/migrate entrypoints share one tree with no duplicated layers).
RUN rm -rf node_modules
COPY --from=prod-deps --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --chown=nextjs:nodejs migrate.js worker.js cli.js ./
# Shared retention SQL and error reporting required by worker.js at runtime.
COPY --chown=nextjs:nodejs lib/jobs/cleanup-sql.mjs lib/jobs/error-reporting.mjs ./lib/jobs/
# import.js is a build artifact (gitignored), so it comes from the builder.
COPY --from=builder --chown=nextjs:nodejs /app/import.js ./import.js
COPY --from=builder --chown=nextjs:nodejs /app/video-job.js ./video-job.js
COPY --chown=nextjs:nodejs db/migrations ./db/migrations
# Deployment bundle: the Compose/env files and operator scripts an
# install needs, shipped inside the image so a server can run from the
# published image alone, without a checkout of this repository. Extract with:
#   docker run --rm --user root -v "$PWD:/out" <image> cp -rp /deploy/. /out/
COPY --chown=nextjs:nodejs docker/docker-compose.yml docker/dev-host-ports.yml docker/docker-compose.bluegreen.yml docker/docker-compose.errors.yml /deploy/docker/
COPY --chown=nextjs:nodejs .env.example /deploy/.env.example
COPY --chown=nextjs:nodejs scripts/dev-up.sh scripts/quickstart.sh scripts/backup.sh scripts/backup-rustfs.sh scripts/restore.sh scripts/deploy-blue-green.sh /deploy/scripts/
COPY --chown=nextjs:nodejs docker/deploy-readme.md /deploy/README.md

USER nextjs
EXPOSE 4000
CMD ["node", "server.js"]
