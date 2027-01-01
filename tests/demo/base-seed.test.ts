import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { db, pool } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { tickets } from "@/db/schema/tickets";
import { pageComments, pageTemplates, pageVersions } from "@/db/schema/wiki";
import { seedBase } from "@/db/seed";
import { SEED_IDS, seedId } from "@/db/seed-ids";
import { checkContentJson } from "@/lib/editor/validate-content";
import { wikiContentJsonSchema } from "@/lib/wiki/schemas";
import { resetTestDatabase } from "../factories/database";

/** Exact row counts of the base fixture, per table with at least one row, so drift shows up in tests. */
const EXPECTED_BASE = {
  comments: 2,
  ticket_labels: 2,
  ticket_types: 5,
  tickets: 3,
  labels: 2,
  meeting_action_items: 1,
  meeting_attendees: 2,
  meetings: 1,
  memberships: 3,
  notifications: 1,
  page_comments: 1,
  page_ticket_refs: 1,
  page_templates: 1,
  page_versions: 1,
  pages: 1,
  project_components: 1,
  project_releases: 1,
  projects: 1,
  space_members: 1,
  spaces: 1,
  sprint_ticket_history: 2,
  sprints: 2,
  statuses: 3,
  user_settings: 4,
  users: 4,
  workflows: 1,
  workflow_statuses: 3,
  workflow_transitions: 3,
  workspaces: 1,
};

/** Every public table's non-zero row count, so a new table or a dropped row shows up too. */
async function tableCounts(): Promise<Record<string, number>> {
  const tables = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public' order by tablename`,
  );
  const query = tables.rows
    .map(({ tablename }) => `select '${tablename}' as t, count(*)::int as n from "public"."${tablename}"`)
    .join(" union all ");
  const counts = await db.execute<{ t: string; n: number }>(sql.raw(query));
  return Object.fromEntries(counts.rows.filter((row) => row.n > 0).map((row) => [row.t, row.n]));
}

beforeEach(async () => {
  await resetTestDatabase(pool);
});

describe("base seed", () => {
  it("keeps exactly the fixture every other test relies on", async () => {
    await seedBase();
    expect(await tableCounts()).toEqual(EXPECTED_BASE);
  });

  it("is idempotent: a second run changes no row counts", async () => {
    await seedBase();
    const first = await tableCounts();
    await seedBase();
    expect(await tableCounts()).toEqual(first);
  }, 30_000);

  it("every seeded id is a valid UUID, including generated ones", () => {
    for (const id of Object.values(SEED_IDS)) expect(z.uuid().safeParse(id).success, id).toBe(true);
    const generated = seedId("LK-12");
    expect(seedId("LK-12")).toBe(generated);
    expect(z.uuid().safeParse(generated).success).toBe(true);
    expect(generated[14]).toBe("4");
    expect("89ab").toContain(generated[19]);
    expect(seedId("LK-13")).not.toBe(generated);
  });

  it("every seeded rich-text document passes the content validator", async () => {
    await seedBase();
    const plainDocs = [
      ...(await db.select({ json: tickets.descriptionJson }).from(tickets)),
      ...(await db.select({ json: comments.bodyJson }).from(comments)),
      ...(await db.select({ json: pageComments.bodyJson }).from(pageComments)),
    ].filter((row) => row.json !== null && row.json !== undefined);
    for (const [index, row] of plainDocs.entries()) {
      expect(checkContentJson(row.json, { label: `doc ${index}` }), `doc ${index}`).toBeNull();
    }
    const wikiDocs = [
      ...(await db.select({ json: pageVersions.contentJson }).from(pageVersions)),
      ...(await db.select({ json: pageTemplates.contentJson }).from(pageTemplates)),
    ].filter((row) => row.json !== null && row.json !== undefined);
    for (const [index, row] of wikiDocs.entries()) {
      expect(wikiContentJsonSchema.safeParse(row.json).success, `wiki doc ${index}`).toBe(true);
    }
  });
});
