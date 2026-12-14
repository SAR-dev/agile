/**
 * Commands and URLs shown on the landing page and the Docker docs page.
 * Code is the same in every language, so it lives here rather than in messages.
 * Keep in step with scripts/quickstart.sh, scripts/dev-up.sh and docs/docker.md.
 */
const PUBLIC_IMAGE = "ghcr.io/sar-dev/agile:latest";

/**
 * Fresh machine with only Docker: pull the public image, extract the deployment
 * bundle it carries at /deploy (Compose files, Caddyfile, env template, scripts),
 * then start, migrate and create the first workspace. No source clone needed.
 */
export const RUN_LINES = [
  "mkdir agile && cd agile",
  `docker pull ${PUBLIC_IMAGE}`,
  `docker run --rm --user root -v "$PWD:/out" ${PUBLIC_IMAGE} cp -rp /deploy/. /out/`,
  `APP_IMAGE=${PUBLIC_IMAGE} bash scripts/quickstart.sh`,
] as const;

/** Compose prefix for the local stack (docs/docker.md A4). --env-file so APP_IMAGE resolves on re-runs. */
export const LOCAL_COMPOSE =
  "docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev";
export const LOCAL_STOP = [`${LOCAL_COMPOSE} down`] as const;
export const LOCAL_START = [`${LOCAL_COMPOSE} up -d`] as const;
export const LOCAL_RESET = [`${LOCAL_COMPOSE} down -v`] as const;

/** Compose prefix for a server deployment (docs/docker.md B4). Always carries --env-file. */
export const SERVER_COMPOSE_DEFINITION = 'COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"';
const MIGRATE = "$COMPOSE run --rm app node migrate.js";

type Block = {
  label: "extract" | "createFiles" | "prefix" | "pull" | "data" | "migrate" | "workspace" | "start" | "verify";
  lines: readonly string[];
};

/** docs/docker.md Part B, condensed. Message keys: dockerDocs.server.steps.<id> and dockerDocs.labels.<label>. */
export const SERVER_STEPS: readonly {
  id: "files" | "secrets" | "env" | "image" | "migrate" | "workspace" | "start";
  blocks: readonly Block[];
}[] = [
  {
    id: "files",
    blocks: [
      {
        label: "extract",
        lines: [
          "mkdir agile && cd agile",
          "docker pull ghcr.io/sar-dev/agile:<release-tag>",
          'docker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:<release-tag> cp -rp /deploy/. /out/',
        ],
      },
    ],
  },
  {
    id: "secrets",
    blocks: [
      {
        label: "createFiles",
        lines: [
          "cp .env.example .env.production",
          "mkdir -p secrets",
          "printf '%s\\n' \"$(openssl rand -hex 32)\" > secrets/pg_password",
          "chmod 600 .env.production secrets/pg_password",
        ],
      },
    ],
  },
  { id: "env", blocks: [] },
  {
    id: "image",
    blocks: [
      { label: "prefix", lines: [SERVER_COMPOSE_DEFINITION] },
      { label: "pull", lines: ["docker pull \"$(grep '^APP_IMAGE=' .env.production | cut -d= -f2-)\""] },
    ],
  },
  {
    id: "migrate",
    blocks: [
      { label: "data", lines: ["$COMPOSE up -d postgres rustfs", "$COMPOSE ps"] },
      { label: "migrate", lines: [MIGRATE] },
    ],
  },
  {
    id: "workspace",
    blocks: [
      {
        label: "workspace",
        lines: [
          '$COMPOSE run --rm app node cli.js create-workspace --name "My Workspace" --owner-email you@example.com --owner-name "Your Name"',
        ],
      },
    ],
  },
  {
    id: "start",
    blocks: [
      { label: "start", lines: ["$COMPOSE up -d app worker caddy", "$COMPOSE ps"] },
      { label: "verify", lines: ["curl -fsS http://127.0.0.1:4000/api/health", "curl -I https://example.com"] },
    ],
  },
];

export const UPDATE_MIGRATE = [MIGRATE] as const;
export const UPDATE_STEPS = [
  "scripts/backup.sh",
  "docker pull ghcr.io/sar-dev/agile:<new-tag>",
  MIGRATE,
  "$COMPOSE up -d app worker",
] as const;

/** Branding settings for `.env.production` (docs/docker.md, "Branding"). The values are examples. */
export const BRAND_ENV_LINES = [
  "APP_NAME=Acme Work",
  "APP_TAGLINE=Planning for the Acme team",
  "APP_PRIMARY_COLOR=#2563eb",
  "APP_LOGO_URL=/branding/logo.svg",
] as const;

/** Put the logo next to `.env.production`, then recreate the app service (needs the `$COMPOSE` prefix, B4). */
export const BRAND_APPLY = ["mkdir -p branding && cp /path/to/your-logo.svg branding/logo.svg", "$COMPOSE up -d app"] as const;
