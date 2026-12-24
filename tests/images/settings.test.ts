import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { users } from "@/db/schema/identity";
import { instanceSettings } from "@/db/schema/settings";
import { getImageSettings, setImageSettings } from "@/lib/admin/service";
import { ForbiddenError } from "@/lib/errors";
import { contextImagePolicySchema, getImagePolicy, imageProcessingSettingsSchema, invalidateImagePolicyCache } from "@/lib/images/policy";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createUser } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: () => undefined,
  }),
}));

function ctxFor(userId: string, systemRole: "admin" | "user"): Ctx {
  return { userId, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set(), systemRole };
}

beforeEach(async () => {
  await resetTestDb();
  await db.delete(instanceSettings);
  invalidateImagePolicyCache();
});

describe("image processing settings service", () => {
  it("rejects non-admins on read and write", async () => {
    const user = await createUser();
    const ctx = ctxFor(user.id, "user");
    await expect(getImageSettings(ctx)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setImageSettings(ctx, { contexts: {} } as never)).rejects.toBeInstanceOf(ForbiddenError);
    const rows = await db.select().from(instanceSettings);
    expect(rows).toHaveLength(0);
  });

  it("persists settings, audits the change, and serves the effective policy", async () => {
    const admin = await createUser();
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));
    const ctx = ctxFor(admin.id, "admin");

    const wiki = contextImagePolicySchema.parse({ runAt: "server", preset: "balanced" });
    const saved = await setImageSettings(ctx, imageProcessingSettingsSchema.parse({ contexts: { wiki } }));
    expect(saved.contexts.wiki.runAt).toBe("server");
    expect(saved.contexts.ticket.runAt).toBe("off");

    const policy = await getImagePolicy("wiki");
    expect(policy.format).toBe("webp");
    expect(policy.quality).toBe(75);
    expect(policy.maxLongEdge).toBe(1920);

    const [row] = await db.select().from(instanceSettings);
    expect(row?.key).toBe("image_processing");
    expect(row?.updatedBy).toBe(admin.id);

    const audit = await db.select().from(adminAudit).where(eq(adminAudit.action, "settings:image-processing"));
    expect(audit).toHaveLength(1);
  });

  it("validates stored values and falls back to defaults when invalid", async () => {
    const admin = await createUser();
    const ctx = ctxFor(admin.id, "admin");
    await db.insert(instanceSettings).values({ key: "image_processing", value: { contexts: { ticket: { quality: 999 } } } });
    invalidateImagePolicyCache();
    const settings = await getImageSettings(ctx);
    expect(settings.contexts.ticket.runAt).toBe("off");
  });
});
