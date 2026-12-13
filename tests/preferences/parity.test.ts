import { beforeEach, describe, expect, it, vi } from "vitest";
import { notificationType } from "@/db/schema/enums";
import type { Ctx } from "@/lib/permissions/can";
import { listPreferences, updatePreference } from "@/lib/preferences/service";
import { resetTestDb } from "../factories/test-db";
import { createUser } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

beforeEach(async () => {
  await resetTestDb();
});

describe("notification preference coverage", () => {
  it("lists every notification type in the enum, defaulting all channels on", async () => {
    const user = await createUser();
    const ctx: Ctx = { userId: user.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() };
    const view = await listPreferences(ctx);
    expect(Object.keys(view.types).sort()).toEqual([...notificationType.enumValues].sort());
    for (const type of notificationType.enumValues) {
      expect(view.types[type]).toEqual({ inApp: true, email: true });
    }
  });

  it("lets users disable each of the formerly locked-on types", async () => {
    const user = await createUser();
    const ctx: Ctx = { userId: user.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() };
    for (const type of ["page_review_due", "page_published", "page_updated", "access_requested", "access_decided"] as const) {
      await updatePreference(ctx, type, "email", false);
    }
    const view = await listPreferences(ctx);
    for (const type of ["page_review_due", "page_published", "page_updated", "access_requested", "access_decided"] as const) {
      expect(view.types[type]?.email).toBe(false);
    }
  });
});
