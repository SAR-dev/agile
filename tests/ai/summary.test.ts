import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assistPageSummaryAction } from "@/app/actions/ai";
import { db } from "@/db/index";
import { workspaceAiSettings } from "@/db/schema/ai";
import { spaceMembers } from "@/db/schema/wiki";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { createAiSettings } from "../factories/ai";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";
import { completion, type MockAiServer, startMockAiServer } from "./mock-ai-server";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));
const localeState = vi.hoisted(() => ({ locale: "en" as "en" | "ja" }));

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
  headers: async () => new Headers({ "accept-language": "en-US" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next-intl/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl/server")>();
  return { ...actual, getLocale: async () => localeState.locale };
});

let server: MockAiServer;

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const viewer = await createUser({ name: "Viewer" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: viewer.id, role: "member" });
  await createWorkspace({ ownerId: outsider.id });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  const space = await createSpace(ownerCtx, workspace.id, { key: "DOC", name: "Docs" });
  const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Summary page" });
  await db.insert(spaceMembers).values({ spaceId: space.id, userId: viewer.id, access: "view" });
  await createAiSettings({ workspaceId: workspace.id, userId: owner.id, baseUrl: server.url, enabled: true, apiKey: "sk-summary" });
  return { owner, member, viewer, outsider, workspace, space, page };
}

beforeEach(async () => {
  state.jar.clear();
  localeState.locale = "en";
  await resetTestDb();
  server = await startMockAiServer(() => ({ body: completion("- One decision\\n- One question") }));
});

afterEach(async () => {
  await server.close();
});

describe("assistPageSummaryAction", () => {
  it("summarises for a space editor and sends the page title", async () => {
    const s = await setup();
    await login(s.member);
    const result = await assistPageSummaryAction({
      workspaceId: s.workspace.id,
      spaceKey: s.space.key,
      pageId: s.page.id,
      currentText: "The page body",
    });
    expect(result).toEqual({ ok: true, data: { text: "- One decision\\n- One question" } });
    const body = JSON.parse(server.requests.at(-1)?.body ?? "{}") as { messages?: { content: string }[] };
    expect(body.messages?.[1]?.content).toContain("Page: Summary page");
    expect(body.messages?.[1]?.content).toContain("The page body");
  });

  it("rejects a space viewer without edit access", async () => {
    const s = await setup();
    await login(s.viewer);
    expect(await assistPageSummaryAction({ workspaceId: s.workspace.id, spaceKey: s.space.key, pageId: s.page.id })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(server.requests).toHaveLength(0);
  });

  it("returns not found for an outsider", async () => {
    const s = await setup();
    await login(s.outsider);
    expect(await assistPageSummaryAction({ workspaceId: s.workspace.id, spaceKey: s.space.key, pageId: s.page.id })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(server.requests).toHaveLength(0);
  });

  it("refuses a disabled configuration and follows the request locale", async () => {
    const s = await setup();
    await login(s.member);
    await db.update(workspaceAiSettings).set({ enabled: false });
    expect(await assistPageSummaryAction({ workspaceId: s.workspace.id, spaceKey: s.space.key, pageId: s.page.id })).toMatchObject({
      ok: false,
      error: { code: "validation", key: "ai.notEnabled" },
    });
    expect(server.requests).toHaveLength(0);

    await db.update(workspaceAiSettings).set({ enabled: true });
    localeState.locale = "ja";
    expect((await assistPageSummaryAction({ workspaceId: s.workspace.id, spaceKey: s.space.key, pageId: s.page.id })).ok).toBe(true);
    const body = JSON.parse(server.requests.at(-1)?.body ?? "{}") as { messages?: { content: string }[]; max_tokens?: number };
    expect(body.messages?.[0]?.content).toContain("Write the summary in Japanese");
    expect(body.max_tokens).toBe(1200);
  });
});
