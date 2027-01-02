import "server-only";

import { z } from "zod";

/**
 * All environment access lives here. Development defaults point at the local
 * Compose services; production must provide real secrets explicitly.
 */
/** Development defaults. In production the app refuses to start with any of
 * these values (see the guard below); saving data encrypted with a
 * published default would not be secret at all. */
export const DEV_AI_ENC_KEY = "dev-only-ai-encryption-key-change-me-000000";
export const DEV_AUTH_SECRET = "dev-only-auth-secret-change-me";
export const DEV_TOTP_ENC_KEY = "dev-only-totp-encryption-key-change-me-000000";
/** Development fallback for the job bearer; mirrors worker.js. Unset in production. */
export const DEV_JOB_SECRET = "dev-only-job-secret-change-me";

/** An empty value (`APP_NAME=` in an env file) means "not set". */
const optionalText = <T extends z.ZodType>(inner: T) =>
  z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? undefined : value), inner.optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url().default("postgres://postgres:dev@localhost:55432/app"),
  // Session-mode (unpooled) URL for connections that cannot share a
  // transaction-mode pooler: Postgres LISTEN and pg-boss advisory locks.
  // Neon/Supabase integrations expose this alongside the pooled DATABASE_URL.
  DATABASE_URL_UNPOOLED: z.string().url().optional(),
  // Shared secret the standalone worker sends to /api/jobs/* (Authorization:
  // Bearer …). Dedicated to job authorization only — never the AUTH_SECRET
  // HMAC key. CRON_SECRET (Vercel Cron / legacy deploys) is accepted as a
  // fallback when JOB_SECRET is unset.
  JOB_SECRET: z.string().min(16).optional(),
  CRON_SECRET: z.string().min(16).optional(),
  // How outbound email/webhook jobs are dispatched: "boss" queues pg-boss
  // jobs for the standalone worker (self-host default); "sweep" leaves rows
  // pending for the /api/jobs/* cron sweeps (serverless/free deployments).
  JOB_DISPATCH: z.enum(["boss", "sweep"]).default("boss"),
  // Read-only mock fixture API (/api/mock/*) in production (demos/tests only).
  ALLOW_MOCK_API: z
    .string()
    .default("0")
    .transform((value) => value === "1" || value.toLowerCase() === "true"),
  TEST_DATABASE_URL: z.string().url().default("postgres://postgres:dev@localhost:55432/app_test"),
  // Virus scanning transport (ClamAV). The on/off policy itself is an
  // instance setting edited by system admins; this env is the master
  // kill-switch plus where clamd listens (Compose service name by default).
  VIRUS_SCAN_ENABLED: z
    .string()
    .default("1")
    .transform((value) => value === "1" || value.toLowerCase() === "true"),
  VIRUS_SCAN_HOST: z.string().default("clamav"),
  VIRUS_SCAN_PORT: z.coerce.number().int().positive().default(3310),
  AUTH_SECRET: z.string().min(16).default(DEV_AUTH_SECRET),
  TOTP_ENC_KEY: z.string().min(32).default(DEV_TOTP_ENC_KEY),
  AI_ENC_KEY: z.string().min(32).default(DEV_AI_ENC_KEY),
  // Let a workspace reach an Ollama/LM Studio box on its own network. Metadata
  // and link-local addresses stay blocked either way (lib/ai/url-policy.ts).
  // Separate from AI_ALLOW_PRIVATE_NETWORK: link embeds are fetched for any
  // signed-in user who pastes a URL, so private fetches stay opt-in here.
  LINK_EMBED_ALLOW_PRIVATE_NETWORK: z
    .string()
    .default("0")
    .transform((value) => value === "1" || value.toLowerCase() === "true"),
  AI_ALLOW_PRIVATE_NETWORK: z
    .string()
    .default("0")
    .transform((value) => value === "1" || value.toLowerCase() === "true"),
  // Two-way Git sync (Phase 5): one GitHub App for the whole server. The
  // private key stays in the environment (PEM, literal "\n" allowed); only
  // per-installation ids live in the database.
  GITHUB_APP_ID: optionalText(z.string().trim().min(1).max(32)),
  GITHUB_APP_PRIVATE_KEY: optionalText(z.string().trim().min(1)),
  // Where the App lives (GitHub Enterprise: `https://host/api/v3`). Operator-owned
  // because the App JWT is sent here.
  GITHUB_API_URL: optionalText(z.string().trim().url().startsWith("https://")),
  // `workspace-slug:installation-id`, comma-separated. An installation id is
  // guessable and the App is shared, so the operator says who may use which.
  GITHUB_APP_INSTALLATIONS: z.string().default(""),
  // Exact self-hosted GitLab hosts the server may call on private networks.
  // Operator-owned allowlist: workspace owners cannot change it, and it does
  // not widen any other feature's network policy. Comma-separated.
  GITLAB_PRIVATE_HOSTS: z.string().default(""),
  // Optional custom CA bundle (PEM) for self-hosted GitLab TLS. Certificate
  // verification stays on; this only adds a trust anchor.
  GITLAB_CA_CERT: optionalText(z.string().trim().min(1)),
  APP_URL: z.string().url().default("http://localhost:4000"),
  // Optional error reporting (Sentry-compatible DSN, e.g. Bugsink). Empty = off.
  // worker.js reads the same variable.
  SENTRY_DSN: optionalText(z.string().trim().url()),
  // Instance branding (docs/docker.md, Branding). All optional: unset keeps the shipped defaults.
  APP_NAME: optionalText(
    z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^\P{Cc}+$/u),
  ),
  APP_TAGLINE: optionalText(
    z
      .string()
      .trim()
      .max(120)
      .regex(/^\P{Cc}*$/u),
  ),
  // Checked against the origin allowlist in lib/branding.ts; anything else is ignored there.
  APP_LOGO_URL: optionalText(z.string().trim()),
  // Strict hex only: the value is written into a <style> element.
  APP_PRIMARY_COLOR: optionalText(
    z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/),
  ),
  // Public contact address shown on the marketing landing page. Environment-owned
  // so one image can serve multiple operators without rebuilding (runtime branding).
  CONTACT_EMAIL: z.string().trim().email().default("contact@example.com"),
  // Only enable when the app is exclusively behind your own proxy, which overwrites
  // X-Forwarded-For. Otherwise the app ignores the client-controllable header.
  TRUST_PROXY: z
    .string()
    .default("0")
    .transform((value) => value === "1" || value.toLowerCase() === "true"),
  SMTP_HOST: z.string().default("localhost"),
  SMTP_PORT: z.coerce.number().int().positive().default(11025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default("Agile <no-reply@example.test>"),
  // Optional single OIDC provider for SSO (Phase 12). All three must be set
  // or SSO is disabled; linking/JIT rules live in lib/auth/oidc.ts.
  OIDC_ISSUER_URL: z.string().url().optional(),
  // draw.io embed (Step 4): base URL of the diagrams.net embed editor
  // (https://embed.diagrams.net or a self-hosted sidecar). Unset/empty =
  // feature unconfigured: no iframe is rendered and the CSP gains no
  // frame-src. Must be https; http is allowed only in development (local
  // sidecar). The browser learns the value at runtime from
  // /api/diagrams/config, mirroring the branding precedent (build-time
  // NEXT_PUBLIC_ would freeze the prebuilt image's value).
  DIAGRAMS_URL: optionalText(
    z
      .string()
      .trim()
      .url()
      .refine(
        (value) => {
          const url = new URL(value);
          return url.protocol === "https:" || (url.protocol === "http:" && process.env.NODE_ENV === "development");
        },
        { message: "DIAGRAMS_URL must be https (http is allowed only in development)" },
      ),
  ),
  OIDC_CLIENT_ID: z.string().min(1).optional(),
  OIDC_CLIENT_SECRET: z.string().min(1).optional(),
  // Storage endpoint/credentials: RUSTFS_* names win, with AWS_* fallbacks so
  // managed S3-compatible providers (R2/S3 storage integrations that inject
  // AWS_ENDPOINT_URL_S3 + AWS_ACCESS_KEY_ID/SECRET) work without renaming.
  RUSTFS_ENDPOINT: z.string().default(process.env.RUSTFS_ENDPOINT ?? process.env.AWS_ENDPOINT_URL_S3 ?? "http://localhost:9000"),
  // What the browser is handed in a presigned URL. Same as the server endpoint
  // unless a public one is configured (the `files.` subdomain in production); it
  // must be reachable from the client and must forward the path unchanged.
  RUSTFS_PUBLIC_ENDPOINT: z
    .string()
    .default(
      process.env.RUSTFS_PUBLIC_ENDPOINT ?? process.env.RUSTFS_ENDPOINT ?? process.env.AWS_ENDPOINT_URL_S3 ?? "http://localhost:9000",
    ),
  // Tests run against the dev RustFS but in a dedicated bucket so they never
  // touch real attachments.
  RUSTFS_BUCKET: z.string().default(process.env.RUSTFS_BUCKET ?? (process.env.NODE_ENV === "test" ? "attachments-test" : "attachments")),
  RUSTFS_ACCESS_KEY: z.string().default(process.env.RUSTFS_ACCESS_KEY ?? process.env.AWS_ACCESS_KEY_ID ?? "dev"),
  RUSTFS_SECRET_KEY: z.string().default(process.env.RUSTFS_SECRET_KEY ?? process.env.AWS_SECRET_ACCESS_KEY ?? "dev-secret-change-me"),
});

export type Env = z.infer<typeof schema>;

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.issues.map((ticket) => ticket.path.join(".")).join(", ")}`);
}

export const env: Env = parsed.data;

/**
 * The secret /api/jobs/* accepts: JOB_SECRET, falling back to CRON_SECRET.
 * Outside production an unset pair falls back to the published development
 * value so the local worker and app agree with zero configuration (the
 * worker mirrors this in worker.js); in production it stays undefined and
 * every job request is rejected until a real secret is configured.
 */
/** Exact GitLab hosts allowed on private networks (lowercased, port-free). */
export function parseGitlabPrivateHosts(raw: string | undefined): string[] {
  return [...new Set((raw ?? "").split(",").map((host) => host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "")))]
    .filter((host) => host.length > 0 && host.length <= 253)
    .slice(0, 50);
}

export const gitlabPrivateHosts: string[] = parseGitlabPrivateHosts(parsed.data.GITLAB_PRIVATE_HOSTS);

/** `slug:installationId` pairs; malformed entries grant nothing. */
export function parseGithubInstallations(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((entry) => entry.replace(/\s/g, "").toLowerCase())
    .filter((entry) => /^[a-z0-9-]+:\d+$/.test(entry));
}

export const githubInstallations: string[] = parseGithubInstallations(parsed.data.GITHUB_APP_INSTALLATIONS);
export const githubApiUrl: string = (parsed.data.GITHUB_API_URL ?? "https://api.github.com").replace(/\/+$/, "");

/** PEM text from an env value: literal "\n" sequences become real newlines. */
export function pemFromEnv(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.includes("\\n") && !value.includes("\n") ? value.replace(/\\n/g, "\n") : value;
}

export const githubAppPrivateKey: string | undefined = pemFromEnv(parsed.data.GITHUB_APP_PRIVATE_KEY);
export const gitlabCaCert: string | undefined = pemFromEnv(parsed.data.GITLAB_CA_CERT);

export const jobSecret: string | undefined =
  parsed.data.JOB_SECRET ?? parsed.data.CRON_SECRET ?? (parsed.data.NODE_ENV === "production" ? undefined : DEV_JOB_SECRET);

// Fail fast in production: a published development default must never
// encrypt TOTP secrets, AI keys or HMAC login codes on a real deployment.
// Skipped during `next build` (NEXT_PHASE=phase-production-build) because
// image builds run without runtime secrets; `next start` has no such phase,
// so a production server with a default still refuses to boot. Development
// and test keep the convenient local defaults.
if (parsed.data.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
  const defaults = [
    ["AUTH_SECRET", parsed.data.AUTH_SECRET === DEV_AUTH_SECRET],
    ["TOTP_ENC_KEY", parsed.data.TOTP_ENC_KEY === DEV_TOTP_ENC_KEY],
    ["AI_ENC_KEY", parsed.data.AI_ENC_KEY === DEV_AI_ENC_KEY],
    ["JOB_SECRET", parsed.data.JOB_SECRET === DEV_JOB_SECRET],
    ["RUSTFS_ACCESS_KEY", parsed.data.RUSTFS_ACCESS_KEY === "dev"],
    ["RUSTFS_SECRET_KEY", parsed.data.RUSTFS_SECRET_KEY === "dev-secret-change-me"],
  ]
    .filter(([, isDefault]) => isDefault)
    .map(([name]) => name);
  if (defaults.length > 0) {
    throw new Error(
      `Refusing to start in production with development-default secrets: ${defaults.join(", ")}. ` +
        "Set real random values in the environment (see docs/env.md).",
    );
  }
}

/**
 * Direct (session-mode) database URL for LISTEN/pg-boss/migrations. Falls
 * back to DATABASE_URL when no unpooled variant is configured (self-host).
 */
export const sessionDatabaseUrl =
  parsed.data.NODE_ENV === "test" ? parsed.data.TEST_DATABASE_URL : (parsed.data.DATABASE_URL_UNPOOLED ?? parsed.data.DATABASE_URL);
