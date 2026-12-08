/**
 * Every e2e helper runs destructive fixture SQL (DELETE FROM rate_limits,
 * reset login codes, mutate memberships). Refuse to connect to anything that
 * is not obviously a local or CI database; an explicit opt-in is available
 * for unusual CI networking (for example a container hostname).
 */
const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres:dev@localhost:55432/app";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function assertTestDatabaseUrl(): string {
  if (process.env.E2E_ALLOW_DB === "1") return DATABASE_URL;

  let host: string;
  try {
    host = new URL(DATABASE_URL).hostname.toLowerCase();
  } catch {
    throw new Error("E2E: DATABASE_URL is not a valid connection string");
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `E2E: refusing to run fixture SQL against database host "${host}". ` +
        "Use a local/CI database or set E2E_ALLOW_DB=1 if this is a trusted isolated test instance.",
    );
  }
  return DATABASE_URL;
}

/** Checked at import time so no helper can open a connection before the guard runs. */
export const TEST_DATABASE_URL = assertTestDatabaseUrl();
