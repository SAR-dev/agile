import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { userSettings } from "@/db/schema/identity";
import { lastVisitedWorkspaceId } from "@/lib/navigation/last-visited";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

describe("lastVisitedWorkspaceId", () => {
  it("returns the remembered workspace only while the caller still belongs to it", async () => {
    const user = await createUser();
    const first = await createWorkspace({ ownerId: user.id });
    const second = await createWorkspace({ ownerId: user.id });
    const ctx = {
      userId: user.id,
      memberships: new Map([
        [first.id, "owner" as const],
        [second.id, "member" as const],
      ]),
      projectRoles: new Map(),
      restrictedProjects: new Set<string>(),
      systemRole: "user" as const,
    };

    await db.insert(userSettings).values({ userId: user.id, lastWorkspaceId: second.id });
    expect(await lastVisitedWorkspaceId(ctx)).toBe(second.id);

    await db.update(userSettings).set({ lastWorkspaceId: crypto.randomUUID() });
    expect(await lastVisitedWorkspaceId(ctx)).toBeNull();
  });
});
