import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg, { type Pool } from "pg";
import { env } from "../../lib/env";

const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../db/migrations");

/** Applies every checked-in migration, in filename order, to an empty database. */
export async function applyMigrations(pool: Pool): Promise<void> {
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await pool.query(sql);
  }
}

/** Alias kept for tests that think in terms of "schema" rather than migrations. */
export const createTestSchema = applyMigrations;

export async function createTestDatabase(url: string = env.TEST_DATABASE_URL): Promise<Pool> {
  const pool = new pg.Pool({ connectionString: url });
  await applyMigrations(pool);
  return pool;
}

/** Empties every app table in the test database, leaving pg-boss and extensions intact. */
export async function resetTestDatabase(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  if (rows.length === 0) return;
  const names = rows.map((row) => `"public"."${row.tablename.replaceAll('"', '""')}"`).join(", ");
  await pool.query(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
}
