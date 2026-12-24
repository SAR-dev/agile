import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { db, pool } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { tickets } from "@/db/schema/tickets";
import { pageComments, pageTemplates, pageVersions } from "@/db/schema/wiki";
import { seed } from "@/db/seed";
import { SEED_IDS, seedId } from "@/db/seed-ids";
import { checkContentJson } from "@/lib/editor/validate-content";
import { wikiContentJsonSchema } from "@/lib/wiki/schemas";
import { resetTestDatabase } from "../factories/database";

/**
 * The two seed profiles: `base` is the fixture every other test and e2e spec
 * relies on (its row counts are pinned here so it cannot drift), `demo` is the
 * rich MASS workspace people explore; it must stay idempotent and remove the
 * base fixture rows (DEMO project, DOCS space, Weekly sync, Demo template).
 */

/** Exact row counts of the base profile, per table with at least one row (snapshot 2026-12-18). */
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

async function scalar(query: ReturnType<typeof sql>): Promise<number> {
  const result = await db.execute<{ n: number }>(query);
  return result.rows[0]?.n ?? 0;
}

beforeEach(async () => {
  await resetTestDatabase(pool);
});

describe("seed profiles", () => {
  it("base keeps exactly the fixture every other test relies on", async () => {
    await seed("base");
    expect(await tableCounts()).toEqual(EXPECTED_BASE);
  });

  // Two full seeds: past the 5s default on slow machines.
  it("demo is idempotent: a second run changes no row counts", async () => {
    await seed("demo");
    const first = await tableCounts();
    await seed("demo");
    expect(await tableCounts()).toEqual(first);
  }, 30_000);

  // Three full seeds plus a reset: well past the 5s default.
  it("upgrading base to demo equals a fresh demo", async () => {
    await seed("base");
    await seed("demo");
    const upgraded = await tableCounts();
    await resetTestDatabase(pool);
    await seed("demo");
    expect(await tableCounts()).toEqual(upgraded);
  }, 30_000);

  it("demo respects the invariants the schema does not fully enforce", async () => {
    await seed("demo");

    expect(
      await scalar(
        sql`select count(*)::int as n from (select project_id from sprints where state = 'active' group by project_id having count(*) > 1) x`,
      ),
    ).toBe(0);
    expect(
      await scalar(
        sql`select count(*)::int as n from (select ticket_id from sprint_ticket_history where removed_at is null group by ticket_id having count(*) > 1) x`,
      ),
    ).toBe(0);
    expect(
      await scalar(sql`
        select count(*)::int as n
        from tickets i
        join ticket_types t on t.id = i.type_id
        left join tickets p on p.id = i.parent_id
        left join ticket_types pt on pt.id = p.type_id
        where (t.parent_rule = 'none' and i.parent_id is not null)
           or (t.parent_rule = 'subtask' and i.parent_id is null)
           or (t.parent_rule = 'subtask' and pt.parent_rule is distinct from 'epic_child')
           or (t.parent_rule = 'epic_child' and i.parent_id is not null and pt.parent_rule is distinct from 'none')
      `),
    ).toBe(0);
    expect(
      await scalar(
        sql`select count(*)::int as n from projects p where p.next_ticket_number <= (select coalesce(max(number), 0) from tickets i where i.project_id = p.id)`,
      ),
    ).toBe(0);
    // The demo projects are open to every member: one row would restrict them.
    expect(
      await scalar(
        sql`select count(*)::int as n from project_members pm join projects p on p.id = pm.project_id where p.key in ('ALT', 'FOM', 'KIKU', 'LK')`,
      ),
    ).toBe(0);

    const workspaceTables = await db.execute<{ table_name: string }>(
      sql`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'workspace_id'`,
    );
    for (const { table_name } of workspaceTables.rows) {
      const foreign = await scalar(
        sql.raw(`select count(*)::int as n from "public"."${table_name}" where workspace_id <> '${SEED_IDS.workspace}'`),
      );
      expect(foreign, table_name).toBe(0);
    }
  });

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
    await seed("demo");
    const plainDocs = [
      ...(await db.select({ json: tickets.descriptionJson }).from(tickets)),
      ...(await db.select({ json: comments.bodyJson }).from(comments)),
      ...(await db.select({ json: pageComments.bodyJson }).from(pageComments)),
    ].filter((row) => row.json !== null && row.json !== undefined);
    for (const [index, row] of plainDocs.entries()) {
      expect(checkContentJson(row.json, { label: `doc ${index}` }), `doc ${index}`).toBeNull();
    }
    // Wiki documents additionally allow page links and macros.
    const wikiDocs = [
      ...(await db.select({ json: pageVersions.contentJson }).from(pageVersions)),
      ...(await db.select({ json: pageTemplates.contentJson }).from(pageTemplates)),
    ].filter((row) => row.json !== null && row.json !== undefined);
    for (const [index, row] of wikiDocs.entries()) {
      expect(wikiContentJsonSchema.safeParse(row.json).success, `wiki doc ${index}`).toBe(true);
    }
  });
});
