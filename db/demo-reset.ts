import { fileURLToPath } from "node:url";
import { eq, inArray, sql } from "drizzle-orm";
import { env } from "../lib/env";
import { logger } from "../lib/logger";
import { db, pool } from "./index";
import { users, workspaces } from "./schema";
import { type SeedProfile, seed } from "./seed";
import { SEED_IDS } from "./seed-ids";

/**
 * Restores a demo instance to its pristine state: empties every application table, then runs the
 * regular seed again. Run it from the host like `pnpm seed`, for example from cron (docs/docker.md, A6).
 *
 * Deleting the demo workspace row would not be enough. It cascades through the workspace's own data, but
 * users, their sessions, login codes, rate limits and settings survive it, and visitors change those too
 * (renamed demo users, 2FA, invited users, workspaces created in /admin). So the whole `public` schema is
 * emptied in one transaction, as the test helper `resetTestDatabase` does. pg-boss and the migration
 * journal live in other schemas and are left alone. Files uploaded to object storage are not removed.
 *
 * Destructive, so it refuses unless DEMO_MODE=1 and the database looks like a seeded demo database.
 */
export class DemoResetRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemoResetRefusedError";
  }
}

/** Host, port and database name only: safe to log (no credentials). */
export function describeTarget(connectionString: string): string {
  const url = new URL(connectionString);
  return `${url.hostname}:${url.port || "5432"}${url.pathname}`;
}

/** A seeded demo database has the demo workspace or one of the four demo users; a database with no users at all is also safe to refill. */
async function isDemoDatabase(): Promise<boolean> {
  const [workspace] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, SEED_IDS.workspace)).limit(1);
  if (workspace) return true;
  const seedUserIds = [SEED_IDS.owner, SEED_IDS.member, SEED_IDS.viewer, SEED_IDS.admin];
  const [seedUser] = await db.select({ id: users.id }).from(users).where(inArray(users.id, seedUserIds)).limit(1);
  if (seedUser) return true;
  const [anyUser] = await db.select({ id: users.id }).from(users).limit(1);
  return !anyUser;
}

/** `profile` defaults to the rich demo; tests pass `base` for their exact-count assertions. */
export async function resetDemo(profile: SeedProfile = "demo"): Promise<void> {
  if (!env.DEMO_MODE) {
    throw new DemoResetRefusedError(
      "Refusing to reset: DEMO_MODE is not 1. This command wipes the database and is only for demo instances.",
    );
  }
  if (!(await isDemoDatabase())) {
    throw new DemoResetRefusedError(
      "Refusing to reset: this database has users but none of the seeded demo accounts, so it does not look like a demo database.",
    );
  }

  await db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ tablename: string }>(sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`);
    if (rows.length === 0) throw new DemoResetRefusedError("Refusing to reset: no tables found. Run `pnpm migrate` first.");
    const names = rows.map((row) => `"public"."${row.tablename.replaceAll('"', '""')}"`).join(", ");
    await tx.execute(sql.raw(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`));
  });
  await seed(profile);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  logger.info({ target: describeTarget(env.DATABASE_URL) }, "Resetting demo data");
  resetDemo()
    .then(() => logger.info("Demo reset complete"))
    .catch((error: unknown) => {
      if (error instanceof DemoResetRefusedError) logger.error(error.message);
      else logger.error({ err: error }, "Demo reset failed");
      process.exitCode = 1;
    })
    .finally(() => {
      void pool.end();
    });
}
