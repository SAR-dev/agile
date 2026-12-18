import { Client } from "pg";
import { TEST_DATABASE_URL } from "./db-guard";

/**
 * Clears the sign-in rate-limit counters before the run so repeated local
 * runs never exhaust the 5-per-hour login-code budget. The dev database only.
 * Also refuses a database seeded with the rich demo profile: the specs were
 * written against the base workspace and would fail for the wrong reason.
 */
export default async function globalSetup() {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    const demo = await client.query(
      "SELECT 1 FROM projects p JOIN workspaces w ON w.id = p.workspace_id WHERE w.slug = 'demo' AND p.key = 'ACME' LIMIT 1",
    );
    if (demo.rowCount) {
      throw new Error(
        "E2E: this database was seeded with the demo profile (the ACME project exists). Run `pnpm seed:base` on a fresh database before `pnpm e2e`.",
      );
    }
    await client.query("DELETE FROM rate_limits WHERE key LIKE 'login:%' OR key LIKE 'verify:%'");
  } finally {
    await client.end();
  }
}
