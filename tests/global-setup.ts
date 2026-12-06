import pg from "pg";
import { env } from "../lib/env";
import { applyMigrations } from "./factories/database";

/** Ensure the dedicated test database has the schema before any test file runs. */
export default async function setup() {
  const pool = new pg.Pool({ connectionString: env.TEST_DATABASE_URL });
  const { rows } = await pool.query<{ name: string | null }>("SELECT to_regclass('public.users') AS name");
  if (!rows[0]?.name) await applyMigrations(pool);
  await pool.end();
}
