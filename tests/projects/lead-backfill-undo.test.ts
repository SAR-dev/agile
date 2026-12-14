import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { projectMembers, projects } from "@/db/schema/projects";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

/**
 * The former 0058 unrestrict-lead-backfill statement, inlined after the
 * migration-history squash: it reverses the restricting side effect of the
 * 0036 lead backfill — projects whose only member row is the bulk-inserted
 * lead row become unrestricted again, while intentional restrictions
 * survive. Kept as regression coverage for the statement's logic even
 * though fresh installs no longer replay migrations 0036/0058.
 */
const UNDO_LEAD_BACKFILL_SQL = `
DELETE FROM "project_members" AS pm
USING "projects" AS p
WHERE pm."project_id" = p."id"
  AND pm."role" = 'lead'
  AND pm."user_id" = p."lead_id"
  AND NOT EXISTS (
    SELECT 1 FROM "project_members" AS other
    WHERE other."project_id" = p."id" AND other."user_id" <> pm."user_id"
  )
  AND (
    EXISTS (
      SELECT 1 FROM "project_members" AS batch
      WHERE batch."created_at" = pm."created_at" AND batch."project_id" <> pm."project_id"
    )
    OR EXISTS (
      SELECT 1 FROM "memberships" AS m
      WHERE m."workspace_id" = p."workspace_id" AND m."user_id" = pm."user_id" AND m."role" = 'owner'
    )
  )`;

async function runMigration0058(): Promise<void> {
  const { sql } = await import("drizzle-orm");
  await db.execute(sql.raw(UNDO_LEAD_BACKFILL_SQL));
}

const BULK_TS = new Date("2026-01-01T00:00:00.000Z");

async function addMember(projectId: string, userId: string, role: "lead" | "member", createdAt?: Date) {
  await db.insert(projectMembers).values({ projectId, userId, role, ...(createdAt ? { createdAt } : {}) });
}

async function memberUserIds(projectId: string): Promise<string[]> {
  const rows = await db.select({ userId: projectMembers.userId }).from(projectMembers).where(eq(projectMembers.projectId, projectId));
  return rows.map((row) => row.userId);
}

beforeEach(async () => {
  await resetTestDb();
});

describe("0058 unrestrict_lead_backfill", () => {
  it("removes bulk sole-lead rows, keeps intentional and multi-row restrictions", async () => {
    const owner = await createUser();
    const leadA = await createUser();
    const leadB = await createUser();
    const leadC = await createUser();
    const leadD = await createUser();
    const memberD = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });

    // A + B: sole bulk lead row (shared transaction timestamp from 0036).
    const projectA = await createProject({ workspaceId: workspace.id, leadId: leadA.id });
    const projectB = await createProject({ workspaceId: workspace.id, leadId: leadB.id });
    await addMember(projectA.id, leadA.id, "lead", BULK_TS);
    await addMember(projectB.id, leadB.id, "lead", BULK_TS);

    // C: sole lead row added intentionally later (unique timestamp) — kept.
    const projectC = await createProject({ workspaceId: workspace.id, leadId: leadC.id });
    await addMember(projectC.id, leadC.id, "lead", new Date("2026-06-01T00:00:00.000Z"));

    // D: restricted project with lead + another member — untouched.
    const projectD = await createProject({ workspaceId: workspace.id, leadId: leadD.id });
    await addMember(projectD.id, leadD.id, "lead", BULK_TS);
    await addMember(projectD.id, memberD.id, "member", BULK_TS);

    // E: sole lead row where the lead is the workspace owner (implicit
    // lead; the row is redundant) — removed.
    const projectE = await createProject({ workspaceId: workspace.id, leadId: owner.id });
    await addMember(projectE.id, owner.id, "lead", new Date("2026-05-01T00:00:00.000Z"));

    await runMigration0058();

    expect(await memberUserIds(projectA.id)).toEqual([]);
    expect(await memberUserIds(projectB.id)).toEqual([]);
    expect(await memberUserIds(projectC.id)).toEqual([leadC.id]);
    expect(await memberUserIds(projectD.id)).toEqual(expect.arrayContaining([leadD.id, memberD.id]));
    expect(await memberUserIds(projectE.id)).toEqual([]);

    // lead_id display pointers survive — only the restricting rows go.
    const [afterA] = await db.select({ leadId: projects.leadId }).from(projects).where(eq(projects.id, projectA.id));
    expect(afterA?.leadId).toBe(leadA.id);
  });
});
