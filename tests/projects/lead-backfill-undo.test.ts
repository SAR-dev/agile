import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { projectMembers, projects } from "@/db/schema/projects";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

/**
 * Migration 0058 reverses the restricting side effect of the 0036 lead
 * backfill: projects whose only member row is the bulk-inserted lead row
 * become unrestricted again, while intentional restrictions survive.
 * The test replays the migration SQL by hand (the shared test database is
 * not re-migrated mid-suite).
 */
async function runMigration0058(): Promise<void> {
  const file = path.resolve(process.cwd(), "db/migrations/0058_unrestrict_lead_backfill.sql");
  const sqlText = await readFile(file, "utf8");
  const { sql } = await import("drizzle-orm");
  await db.execute(sql.raw(sqlText));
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
