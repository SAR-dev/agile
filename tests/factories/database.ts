import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg, { type Pool } from "pg";
import { env } from "../../lib/env";

const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../db/migrations");

type JournalEntry = { idx: number; tag: string; when: number };

async function journalEntries(): Promise<JournalEntry[]> {
  const raw = JSON.parse(await readFile(path.join(migrationsDir, "meta", "_journal.json"), "utf8")) as { entries: JournalEntry[] };
  return [...raw.entries].sort((a, b) => a.idx - b.idx);
}

async function sqlFor(tag: string): Promise<string> {
  return readFile(path.join(migrationsDir, `${tag}.sql`), "utf8");
}

function hashOf(sql: string): string {
  return createHash("sha256").update(sql).digest("hex");
}

async function ensureJournalTable(pool: Pool): Promise<void> {
  await pool.query("CREATE SCHEMA IF NOT EXISTS drizzle");
  await pool.query(
    "CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint NOT NULL)",
  );
}

async function stamp(pool: Pool, entry: JournalEntry): Promise<void> {
  const sql = await sqlFor(entry.tag);
  await pool.query("INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)", [hashOf(sql), entry.when]);
}

/** Applies every checked-in migration, in filename order, to an empty database and stamps the journal. */
export async function applyMigrations(pool: Pool): Promise<void> {
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await pool.query(sql);
  }
  await ensureJournalTable(pool);
  const { rows } = await pool.query<{ count: string }>("SELECT count(*) AS count FROM drizzle.__drizzle_migrations");
  if (Number(rows[0]?.count ?? 0) === 0) {
    for (const entry of await journalEntries()) await stamp(pool, entry);
  }
}

/** Alias kept for tests that think in terms of "schema" rather than migrations. */
export const createTestSchema = applyMigrations;

/**
 * Brings an existing test database up to the current migration journal:
 * pending entries (by journal order) are applied and stamped. A legacy
 * database created before journal stamping existed has an empty journal
 * despite having the schema; it is stamped as-is (with a warning) so
 * tracking works from then on — recreate the test DB to be certain.
 */
export async function applyPendingMigrations(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ name: string | null }>("SELECT to_regclass('public.users') AS name");
  if (!rows[0]?.name) {
    await applyMigrations(pool);
    return;
  }
  await ensureJournalTable(pool);
  const entries = await journalEntries();
  const { rows: stamped } = await pool.query<{ count: string }>("SELECT count(*) AS count FROM drizzle.__drizzle_migrations");
  const applied = Number(stamped[0]?.count ?? 0);
  if (applied === 0) {
    console.warn(
      "[tests] test database has no migration journal (created before stamping); stamping current journal without replaying. Recreate app_test if schemas diverge.",
    );
    for (const entry of entries) await stamp(pool, entry);
    return;
  }
  for (const entry of entries.slice(applied)) {
    await pool.query(await sqlFor(entry.tag));
    await stamp(pool, entry);
  }
}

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
