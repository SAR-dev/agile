import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { users } from "@/db/schema/identity";
import { listAudit, logAdminAction } from "@/lib/admin/audit";
import { NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createUser } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function makeAdmin(): Promise<{ ctx: Ctx; userId: string }> {
  const user = await createUser({ name: "Audit Admin" });
  await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, user.id));
  return {
    ctx: { userId: user.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set(), systemRole: "admin" },
    userId: user.id,
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("listAudit", () => {
  it("returns newest first with the actor joined, and null actors for CLI rows", async () => {
    const { ctx, userId } = await makeAdmin();
    await logAdminAction(ctx, "workspace:view", "workspace", crypto.randomUUID(), { slug: "demo" });
    await db
      .insert(adminAudit)
      .values({ actorId: null, action: "admin:promote", targetType: "user", detail: { email: "cli@example.test" } });

    const rows = await listAudit(ctx);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.action).toBe("admin:promote");
    expect(rows[0]?.actorName).toBeNull();
    expect(rows[1]?.action).toBe("workspace:view");
    expect(rows[1]?.actorName).toBe("Audit Admin");
    expect(rows[1]?.actorEmail).toContain("@example.test");
    expect(userId).toBeTruthy();
  });

  it("filters by action and respects the limit", async () => {
    const { ctx } = await makeAdmin();
    await logAdminAction(ctx, "workspace:view", "workspace", crypto.randomUUID());
    await logAdminAction(ctx, "user:deactivate", "user", crypto.randomUUID());
    await logAdminAction(ctx, "user:deactivate", "user", crypto.randomUUID());

    expect(await listAudit(ctx, { action: "user:deactivate" })).toHaveLength(2);
    expect(await listAudit(ctx, { action: "announcement:create" })).toHaveLength(0);
    expect(await listAudit(ctx, { limit: 1 })).toHaveLength(1);
  });

  it("rejects non-admins as not found", async () => {
    const admin = await makeAdmin();
    const member = await createUser();
    const memberCtx: Ctx = {
      userId: member.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await expect(listAudit(memberCtx)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listAudit(admin.ctx)).resolves.toEqual([]);
  });
});
