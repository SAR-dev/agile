/**
 * Commands shown in the landing page's "Run it locally" section.
 * Code is the same in every language, so it lives here rather than in messages.
 * Keep in step with scripts/stack.sh and docs/docker.md.
 */
export const RUN_LINES = [
  "git clone https://github.com/SAR-dev/agile.git && cd agile",
  "bash scripts/stack.sh dev up",
  "pnpm install && node --env-file=.env migrate.js && pnpm seed",
  "pnpm dev",
] as const;

/** Branding settings for `.env.production`, shown in the marketing branding section. Example values only. */
export const BRAND_ENV_LINES = [
  "APP_NAME=Acme Work",
  "APP_TAGLINE=Planning for the Acme team",
  "APP_PRIMARY_COLOR=#2563eb",
  "APP_LOGO_URL=/branding/logo.svg",
] as const;
