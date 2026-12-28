/**
 * Creates the demo dataset's people as active members of the demo workspace.
 * Run it before the import: the importer then finds these accounts by their
 * derived email instead of creating deactivated placeholders.
 *
 *   node --conditions=react-server --import tsx scripts/jira-dataset/seed-people.ts
 */
import { fileURLToPath } from "node:url";
import { inArray } from "drizzle-orm";
import { db, pool } from "../../db/index";
import { memberships, userSettings, users } from "../../db/schema";
import { SEED_IDS } from "../../db/seed-ids";
import { derivedEmail } from "../../lib/import/jira-writer/resolve-author";
import { logger } from "../../lib/logger";
import { PEOPLE } from "./people";

export async function seedPeople(workspaceId: string): Promise<void> {
  const people = PEOPLE.map((name) => {
    const email = derivedEmail(name);
    if (!email) throw new Error(`No email can be derived for "${name}"`);
    return { email, name };
  });
  await db.insert(users).values(people).onConflictDoNothing();
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(
      inArray(
        users.email,
        people.map((person) => person.email),
      ),
    );
  await db
    .insert(userSettings)
    .values(rows.map((row) => ({ userId: row.id })))
    .onConflictDoNothing();
  await db
    .insert(memberships)
    .values(rows.map((row) => ({ workspaceId, userId: row.id, role: "member" as const, joinedAt: new Date() })))
    .onConflictDoNothing();
  logger.info(`Seed complete (${rows.length} dataset people)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seedPeople(SEED_IDS.workspace)
    .catch((error: unknown) => {
      logger.error({ err: error }, "Seeding dataset people failed");
      process.exitCode = 1;
    })
    .finally(() => {
      void pool.end();
    });
}
