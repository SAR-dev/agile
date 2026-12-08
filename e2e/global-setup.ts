import { Client } from "pg";

const databaseUrl = process.env.DATABASE_URL ?? "postgres://postgres:dev@localhost:55432/app";

/**
 * Clears the sign-in rate-limit counters before the run so repeated local
 * runs never exhaust the 5-per-hour login-code budget. The dev database only.
 */
export default async function globalSetup() {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("DELETE FROM rate_limits WHERE key LIKE 'login:%' OR key LIKE 'verify:%'");
  } finally {
    await client.end();
  }
}
