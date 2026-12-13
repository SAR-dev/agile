import pg from "pg";
import { env } from "../lib/env";
import { applyPendingMigrations } from "./factories/database";

/**
 * Ensure the dedicated test database has the current schema before any test
 * file runs: fresh databases are migrated wholesale, existing ones get
 * only the migrations added since they were stamped (see
 * tests/factories/database.ts).
 */
export default async function setup() {
  const pool = new pg.Pool({ connectionString: env.TEST_DATABASE_URL });
  await applyPendingMigrations(pool);
  await pool.end();
}
