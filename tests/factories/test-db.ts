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

export async function resetTestDb(): Promise<void> {
  const expected = new URL(env.TEST_DATABASE_URL).pathname.slice(1);
  const result = await testDb.execute(sql`SELECT current_database() AS name`);
  const actual = result.rows[0]?.name;
  if (typeof actual !== "string" || actual !== expected) {
    throw new Error(`Refusing to reset: connected to ${String(actual)}, expected ${expected}`);
  }
  await testDb.execute(
    sql`TRUNCATE TABLE invites, memberships, workspaces, labels, projects, stars, space_members, spaces, sessions, users RESTART IDENTITY CASCADE`,
  );
}
