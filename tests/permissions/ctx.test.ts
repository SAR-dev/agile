import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { workspaces } from "@/db/schema/workspaces";
import type { Session } from "@/lib/auth/session";
import { getCtx } from "@/lib/permissions/ctx";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

const mocks = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.getSession }));

function sessionFor(userId: string, mfaPending = false): Session {
  return { id: "session-id", userId, mfaPending, expiresAt: new Date("2027-01-01T00:00:00Z") };
}

beforeEach(async () => {
  await resetTestDb();
  mocks.getSession.mockReset();
});

describe("getCtx archived workspace scoping", () => {
  it("omits archived workspaces from memberships used by server actions", async () => {
    const user = await createUser();
    const active = await createWorkspace({ ownerId: user.id });
    const archived = await createWorkspace({ ownerId: user.id });
    await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, archived.id));
    mocks.getSession.mockResolvedValue(sessionFor(user.id));

    const ctx = await getCtx();

    expect(ctx?.memberships.get(active.id)).toBe("owner");
    expect(ctx?.memberships.has(archived.id)).toBe(false);
    expect(ctx?.systemRole).toBe("user");
  });

  it("omits archived workspaces for system admins too (restore is a system-plane action)", async () => {
    const user = await createUser();
    const workspace = await createWorkspace({ ownerId: user.id });
    await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, workspace.id));
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, user.id));
    mocks.getSession.mockResolvedValue(sessionFor(user.id));

    const ctx = await getCtx();

    expect(ctx?.memberships.has(workspace.id)).toBe(false);
    expect(ctx?.systemRole).toBe("admin");
  });

  it("treats a pending-MFA session as logged out", async () => {
    const user = await createUser();
    await createWorkspace({ ownerId: user.id });
    mocks.getSession.mockResolvedValue(sessionFor(user.id, true));
    expect(await getCtx()).toBeNull();
  });

  it("returns null with no session", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect(await getCtx()).toBeNull();
  });
});
