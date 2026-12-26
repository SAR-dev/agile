import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAiSettingsAction, removeAiSettingsAction, saveAiSettingsAction, setAiEnabledAction } from "@/app/actions/ai";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { workspaceAiSettings } from "@/db/schema/ai";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { decryptAiKey } from "@/lib/ai/secret";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const KEY = "sk-test-0123456789";

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  return { owner, member, outsider, workspace, otherWorkspace };
}

async function stored(workspaceId: string) {
  const [row] = await db.select().from(workspaceAiSettings).where(eq(workspaceAiSettings.workspaceId, workspaceId));
  return row;
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("AI settings actions: five cases", () => {
  it("rejects an unauthenticated caller without writing", async () => {
    const { workspace } = await setup();
    expect(await getAiSettingsAction({ slug: workspace.slug })).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    const saved = await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "m" });
    expect(saved).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    expect(await stored(workspace.id)).toBeUndefined();
  });

  it("returns not found for another workspace and changes nothing", async () => {
    const { workspace, outsider } = await setup();
    await login(outsider);
    expect(await getAiSettingsAction({ slug: workspace.slug })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "m" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await stored(workspace.id)).toBeUndefined();
  });

  it("lets members read but not change the settings", async () => {
    const { workspace, member } = await setup();
    await login(member);
    const view = await getAiSettingsAction({ slug: workspace.slug });
    expect(view).toEqual({
      ok: true,
      data: {
        baseUrl: null,
        model: null,
        enabled: false,
        supportsImages: false,
        allowPdfUploads: false,
        hasApiKey: false,
        updatedAt: null,
        updatedByName: null,
      },
    });
    expect(await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "m" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await stored(workspace.id)).toBeUndefined();
  });

  it("lets an owner save, keep, replace and clear the key without ever returning it", async () => {
    const { workspace, owner } = await setup();
    await login(owner);

    const created = await saveAiSettingsAction({
      slug: workspace.slug,
      baseUrl: "https://api.example.test/v1",
      model: "gpt-test",
      apiKey: KEY,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data).toMatchObject({ baseUrl: "https://api.example.test/v1", model: "gpt-test", hasApiKey: true, enabled: false });
    expect(JSON.stringify(created.data)).not.toContain(KEY);

    const first = await stored(workspace.id);
    expect(first?.apiKeyEnc).toBeTruthy();
    expect(first?.apiKeyEnc).not.toBe(KEY);
    expect(decryptAiKey(first?.apiKeyEnc ?? "", workspace.id)).toBe(KEY);

    // Empty key keeps the stored one; clearApiKey removes it; a new string replaces it.
    expect((await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "gpt-test" })).ok).toBe(true);
    expect((await stored(workspace.id))?.apiKeyEnc).toBe(first?.apiKeyEnc);
    expect(
      (await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "gpt-test", apiKey: "sk-next" }))
        .ok,
    ).toBe(true);
    expect(decryptAiKey((await stored(workspace.id))?.apiKeyEnc ?? "", workspace.id)).toBe("sk-next");
    const cleared = await saveAiSettingsAction({
      slug: workspace.slug,
      clearApiKey: true,
      baseUrl: "https://api.example.test/v1",
      model: "gpt-test",
    });
    expect(cleared.ok && cleared.data.hasApiKey).toBe(false);
    expect((await stored(workspace.id))?.apiKeyEnc).toBeNull();
  });

  it("rejects a stale expectedUpdatedAt and invalid input", async () => {
    const { workspace, owner } = await setup();
    await login(owner);
    expect((await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "m" })).ok).toBe(true);

    const stale = await saveAiSettingsAction({
      slug: workspace.slug,
      baseUrl: "https://api.example.test/v1",
      model: "m2",
      expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
    });
    expect(stale).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect((await stored(workspace.id))?.model).toBe("m");

    expect(await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "", model: "m" })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
    expect(
      await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "bad\u0000model" }),
    ).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
  });

  it("toggles enable/disable, removes the configuration and audits the changes without the key", async () => {
    const { workspace, owner } = await setup();
    await login(owner);
    expect(await setAiEnabledAction({ slug: workspace.slug, enabled: true })).toMatchObject({ ok: false, error: { code: "validation" } });

    await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "m", apiKey: KEY });
    const enabled = await setAiEnabledAction({ slug: workspace.slug, enabled: true });
    expect(enabled.ok && enabled.data.enabled).toBe(true);
    expect((await setAiEnabledAction({ slug: workspace.slug, enabled: false })).ok).toBe(true);
    expect((await stored(workspace.id))?.enabled).toBe(false);

    expect((await removeAiSettingsAction({ slug: workspace.slug })).ok).toBe(true);
    expect(await stored(workspace.id)).toBeUndefined();

    const audit = await db.select({ action: adminAudit.action, detail: adminAudit.detail }).from(adminAudit);
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining(["ai_settings:update", "ai_settings:enable", "ai_settings:disable", "ai_settings:delete"]),
    );
    expect(JSON.stringify(audit)).not.toContain(KEY);
  });

  it("gives a system admin with no membership not-found, like any outsider", async () => {
    const { workspace, outsider } = await setup();
    // System admins hold no memberships: drop the one the helper created.
    await db.delete(memberships).where(eq(memberships.userId, outsider.id));
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, outsider.id));
    await login(outsider);
    const saved = await saveAiSettingsAction({ slug: workspace.slug, baseUrl: "https://api.example.test/v1", model: "m" });
    expect(saved).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await stored(workspace.id)).toBeUndefined();
  });
});
