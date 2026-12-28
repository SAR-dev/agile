import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { resolveAuthor } from "@/lib/import/jira-writer/resolve-author";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

describe("jira import author resolution", () => {
  it("creates a placeholder account with a membership when --create-users is set", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const email = `imported-${Date.now()}@example.test`;

    const id = await resolveAuthor(email, "Imported Person", owner.id, { createUsers: true, workspaceId: workspace.id });

    expect(id).not.toBe(owner.id);
    const [created] = await db.select().from(users).where(eq(users.id, id));
    expect(created?.email).toBe(email);
    expect(created?.deactivatedAt).toBeTruthy();
    const [membership] = await db.select().from(memberships).where(eq(memberships.userId, id));
    expect(membership?.workspaceId).toBe(workspace.id);
  });

  it("records a system admin as the author without giving them a membership", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const admin = await createUser();
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));

    const id = await resolveAuthor(admin.email, "Admin Author", owner.id, { createUsers: true, workspaceId: workspace.id });

    expect(id).toBe(admin.id);
    expect(await db.select().from(memberships).where(eq(memberships.userId, admin.id))).toHaveLength(0);
  });

  it("falls back to the operator without --create-users", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id });
    const email = `nobody-${Date.now()}@example.test`;

    const id = await resolveAuthor(email, "Nobody", owner.id, { createUsers: false, workspaceId: workspace.id });

    expect(id).toBe(owner.id);
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
    expect(project.id).toBeTruthy();
  });

  it("derives a synthetic email from the display name when the source has no email", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });

    const id = await resolveAuthor(undefined, "John Q. Public", owner.id, { createUsers: true, workspaceId: workspace.id });

    expect(id).not.toBe(owner.id);
    const [created] = await db.select().from(users).where(eq(users.id, id));
    expect(created?.email).toBe("john.q.public@imported.test");
    expect(created?.name).toBe("John Q. Public");
    expect(created?.deactivatedAt).toBeTruthy();
  });

  it("resolves a previously created derived placeholder even without --create-users", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });

    const first = await resolveAuthor(undefined, "Jane Roe", owner.id, { createUsers: true, workspaceId: workspace.id });
    const second = await resolveAuthor(undefined, "jane roe", owner.id, { createUsers: false, workspaceId: workspace.id });

    expect(second).toBe(first);
  });

  it("falls back to the operator when neither email nor name can derive one", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });

    const id = await resolveAuthor(undefined, "   ", owner.id, { createUsers: true, workspaceId: workspace.id });

    expect(id).toBe(owner.id);
  });

  it("never adds a membership for an account that already exists", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const existing = await createUser();

    const id = await resolveAuthor(existing.email, "Existing", owner.id, { createUsers: true, workspaceId: workspace.id });

    expect(id).toBe(existing.id);
    expect(await db.select().from(memberships).where(eq(memberships.userId, existing.id))).toHaveLength(0);
    // The workspace is untouched: only the owner belongs to it.
    expect(await db.select().from(memberships).where(eq(memberships.workspaceId, workspace.id))).toHaveLength(1);
  });
});
