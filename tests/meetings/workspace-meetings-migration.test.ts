import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { meetings } from "@/db/schema/meetings";
import { projects } from "@/db/schema/projects";
import { workspaces } from "@/db/schema/workspaces";
import { env } from "@/lib/env";
import { resetTestDb, testDb, testPool } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb: db } = await import("../factories/test-db");
  return { db };
});

const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../db/migrations");

/** Dropping the scratch database can race a closing pool client; 57P01/57P03 are benign here. */
function ignoreAdminShutdown(error: Error & { code?: string }) {
  if (error.code !== "57P01" && error.code !== "57P03") throw error;
}

/** Applies the checked-in migrations from `0000` up to and including `lastTag`, in journal order. */
async function migrateUpTo(pool: pg.Pool, lastTag: string): Promise<void> {
  const journal = JSON.parse(await readFile(path.join(migrationsDir, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const last = journal.entries.findIndex((entry) => entry.tag === lastTag);
  if (last < 0) throw new Error(`Unknown migration ${lastTag}`);
  for (const entry of journal.entries.slice(0, last + 1)) {
    await pool.query(await readFile(path.join(migrationsDir, `${entry.tag}.sql`), "utf8"));
  }
}

/** Applies exactly one checked-in migration file. */
async function applyMigration(pool: pg.Pool, tag: string): Promise<void> {
  await pool.query(await readFile(path.join(migrationsDir, `${tag}.sql`), "utf8"));
}

describe("workspace meetings schema (fresh database)", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("requires a workspace, allows no project tag and indexes the workspace calendar", async () => {
    const { rows: columns } = await testPool.query<{ column_name: string; is_nullable: string }>(
      "SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'meetings' AND column_name IN ('workspace_id', 'project_id')",
    );
    const nullable = Object.fromEntries(columns.map((column) => [column.column_name, column.is_nullable]));
    expect(nullable).toEqual({ workspace_id: "NO", project_id: "YES" });
    const { rows: indexes } = await testPool.query<{ indexname: string }>("SELECT indexname FROM pg_indexes WHERE tablename = 'meetings'");
    expect(indexes.map((row) => row.indexname)).toEqual(
      expect.arrayContaining(["meetings_workspace_date_idx", "meetings_project_date_idx"]),
    );
  });

  it("keeps the meeting and clears the tag when its project is deleted; deleting the workspace removes the meeting", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id });
    const meetingId = await insertMeeting({ workspaceId: workspace.id, projectId: project.id, createdBy: owner.id });
    const untaggedId = await insertMeeting({ workspaceId: workspace.id, projectId: null, createdBy: owner.id });

    await testDb.delete(projects).where(eq(projects.id, project.id));
    const kept = await testDb.select().from(meetings).where(eq(meetings.workspaceId, workspace.id));
    expect(kept.map((row) => [row.id, row.projectId]).sort()).toEqual(
      [
        [meetingId, null],
        [untaggedId, null],
      ].sort(),
    );

    await testDb.delete(workspaces).where(eq(workspaces.id, workspace.id));
    expect(await testDb.select().from(meetings).where(eq(meetings.workspaceId, workspace.id))).toHaveLength(0);
  });
});

/** An agenda page is only referenced, so the FK is satisfied with a real page row made through raw SQL. */
async function insertMeeting(input: { workspaceId: string; projectId: string | null; createdBy: string }): Promise<string> {
  const spaceId = randomUUID();
  const pageId = randomUUID();
  const meetingId = randomUUID();
  const key = `S${spaceId.slice(0, 5).toUpperCase().replace(/-/g, "0")}`;
  await testPool.query(`INSERT INTO spaces (id, workspace_id, key, name, created_by) VALUES ($1, $2, $3, 'Notes', $4)`, [
    spaceId,
    input.workspaceId,
    key,
    input.createdBy,
  ]);
  await testPool.query(`INSERT INTO pages (id, space_id, title, created_by) VALUES ($1, $2, 'Agenda', $3)`, [
    pageId,
    spaceId,
    input.createdBy,
  ]);
  await testPool.query(
    `INSERT INTO meetings (id, workspace_id, project_id, agenda_page_id, title, meeting_date, created_by) VALUES ($1, $2, $3, $4, 'Weekly', '2026-01-05', $5)`,
    [meetingId, input.workspaceId, input.projectId, pageId, input.createdBy],
  );
  return meetingId;
}

/**
 * The upgrade path: a database that already holds project-scoped meetings is
 * migrated to 0020, which must backfill `workspace_id` from each meeting's
 * project without archiving or losing anything. A scratch database is used so
 * the legacy rows can be written with the old schema.
 */
describe("0020_workspace_meetings (upgrade from project-scoped meetings)", () => {
  const scratchName = `app_test_wsmeet_${randomUUID().slice(0, 8).replace(/-/g, "")}`;
  const adminUrl = new URL(env.TEST_DATABASE_URL);
  adminUrl.pathname = "/postgres";
  const scratchUrl = new URL(env.TEST_DATABASE_URL);
  scratchUrl.pathname = `/${scratchName}`;
  let admin: pg.Pool;
  let scratch: pg.Pool;

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: adminUrl.toString() });
    admin.on("error", ignoreAdminShutdown);
    await admin.query(`CREATE DATABASE "${scratchName}"`);
    scratch = new pg.Pool({ connectionString: scratchUrl.toString() });
    scratch.on("error", ignoreAdminShutdown);
  });

  afterAll(async () => {
    await scratch?.end();
    await admin?.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [
      scratchName,
    ]);
    await admin?.query(`DROP DATABASE IF EXISTS "${scratchName}"`);
    await admin?.end();
  }, 30_000);

  it("backfills workspace_id from the project, keeps project_id as the tag and leaves the meetings unarchived", async () => {
    await migrateUpTo(scratch, "0019_mushy_nehzno");

    const userId = randomUUID();
    const [wsA, wsB] = [randomUUID(), randomUUID()];
    const [projectA, projectB] = [randomUUID(), randomUUID()];
    const [meetingA, meetingB] = [randomUUID(), randomUUID()];
    await scratch.query(`INSERT INTO users (id, email, name) VALUES ($1, 'legacy@example.test', 'Legacy')`, [userId]);
    await scratch.query(`INSERT INTO workspaces (id, slug, name, created_by) VALUES ($1, 'ws-a', 'A', $3), ($2, 'ws-b', 'B', $3)`, [
      wsA,
      wsB,
      userId,
    ]);
    await scratch.query(`INSERT INTO projects (id, workspace_id, key, name) VALUES ($1, $3, 'AAA', 'A'), ($2, $4, 'BBB', 'B')`, [
      projectA,
      projectB,
      wsA,
      wsB,
    ]);
    // The agenda page is a plain uuid: the legacy FK to pages is switched off for these rows only.
    // The setting is per connection, so one client carries the whole sequence.
    const client = await scratch.connect();
    try {
      await client.query("SET session_replication_role = replica");
      await client.query(
        `INSERT INTO meetings (id, project_id, agenda_page_id, title, meeting_date, created_by) VALUES
           ($1, $3, $5, 'In A', '2026-01-05', $7), ($2, $4, $6, 'In B', '2026-01-06', $7)`,
        [meetingA, meetingB, projectA, projectB, randomUUID(), randomUUID(), userId],
      );
      await client.query("SET session_replication_role = DEFAULT");
    } finally {
      client.release();
    }

    await applyMigration(scratch, "0020_workspace_meetings");

    const { rows } = await scratch.query<{ id: string; workspace_id: string; project_id: string | null; archived_at: Date | null }>(
      "SELECT id, workspace_id, project_id, archived_at FROM meetings ORDER BY title",
    );
    expect(rows).toEqual([
      { id: meetingA, workspace_id: wsA, project_id: projectA, archived_at: null },
      { id: meetingB, workspace_id: wsB, project_id: projectB, archived_at: null },
    ]);
  });
});
