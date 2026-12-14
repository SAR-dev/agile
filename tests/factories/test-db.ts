import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { env } from "@/lib/env";

/**
 * A real Postgres connection to the test database. Test files redirect the
 * `@/db/index` module here with vi.mock so services use the same real database;
 * no query results are faked.
 */
export const testPool = new pg.Pool({ connectionString: env.TEST_DATABASE_URL });
export const testDb = drizzle(testPool);

// The migration that seeds the global (workspace_id = null) built-in templates.
const builtinTemplatesMigration = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../db/migrations/0003_builtin_templates.sql",
);

let builtinTemplatesSql: Promise<string> | null = null;
function builtinTemplatesSeed(): Promise<string> {
  builtinTemplatesSql ??= readFile(builtinTemplatesMigration, "utf8");
  return builtinTemplatesSql;
}

export async function resetTestDb(): Promise<void> {
  const expected = new URL(env.TEST_DATABASE_URL).pathname.slice(1);
  const result = await testDb.execute(sql`SELECT current_database() AS name`);
  const actual = result.rows[0]?.name;
  if (typeof actual !== "string" || actual !== expected) {
    throw new Error(`Refusing to reset: connected to ${String(actual)}, expected ${expected}`);
  }
  await testDb.execute(
    sql`TRUNCATE TABLE import_refs, import_runs, invites, memberships, workspaces, labels, projects, stars, space_members, spaces, sessions, login_codes, rate_limits, users RESTART IDENTITY CASCADE`,
  );
  // Built-in templates are global seed data (workspace_id = null); the TRUNCATE above
  // cascades to page_templates, so reseed them (the statement is idempotent).
  await testPool.query(await builtinTemplatesSeed());
}
