import { z } from "zod";

/**
 * All environment access lives here. Development defaults point at the local
 * Compose services; production must provide real secrets explicitly.
 */
/** Development default; saving an AI key in production with this value is refused. */
export const DEV_AI_ENC_KEY = "dev-only-ai-encryption-key-change-me-000000";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url().default("postgres://postgres:dev@localhost:55432/app"),
  // Session-mode (unpooled) URL for connections that cannot share a
  // transaction-mode pooler: Postgres LISTEN and pg-boss advisory locks.
  // Neon/Supabase integrations expose this alongside the pooled DATABASE_URL.
  DATABASE_URL_UNPOOLED: z.string().url().optional(),
  // Shared secret Vercel Cron sends to /api/jobs/* (Authorization: Bearer …).
  CRON_SECRET: z.string().min(16).optional(),
  // How outbound email/webhook jobs are dispatched: "boss" queues pg-boss
  // jobs for the standalone worker (self-host default); "sweep" leaves rows
  // pending for the /api/jobs/* cron sweeps (serverless/free deployments).
  JOB_DISPATCH: z.enum(["boss", "sweep"]).default("boss"),
  TEST_DATABASE_URL: z.string().url().default("postgres://postgres:dev@localhost:55432/app_test"),
  AUTH_SECRET: z.string().min(16).default("dev-only-auth-secret-change-me"),
  TOTP_ENC_KEY: z.string().min(32).default("dev-only-totp-encryption-key-change-me-000000"),
  AI_ENC_KEY: z.string().min(32).default(DEV_AI_ENC_KEY),
  // Let a workspace reach an Ollama/LM Studio box on its own network. Metadata
  // and link-local addresses stay blocked either way (lib/ai/url-policy.ts).
  AI_ALLOW_PRIVATE_NETWORK: z
    .string()
    .default("0")
    .transform((value) => value === "1" || value.toLowerCase() === "true"),
  APP_URL: z.string().url().default("http://localhost:4000"),
  // Only enable when the app is exclusively behind Caddy, which overwrites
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
  throw new Error(`Invalid environment configuration: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
}

export const env: Env = parsed.data;

/**
 * Direct (session-mode) database URL for LISTEN/pg-boss/migrations. Falls
 * back to DATABASE_URL when no unpooled variant is configured (self-host).
 */
export const sessionDatabaseUrl =
  parsed.data.NODE_ENV === "test" ? parsed.data.TEST_DATABASE_URL : (parsed.data.DATABASE_URL_UNPOOLED ?? parsed.data.DATABASE_URL);
