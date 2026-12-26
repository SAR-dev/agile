import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assistTicketDescriptionAction } from "@/app/actions/ai";
import { db } from "@/db/index";
import { workspaceAiSettings } from "@/db/schema/ai";
import { rateLimits } from "@/db/schema/identity";
import { ticketEvents, tickets } from "@/db/schema/tickets";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import { formatTicketKey } from "@/lib/utils";
import { createAiSettings } from "../factories/ai";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";
import { completion, type MockAiServer, startMockAiServer } from "./mock-ai-server";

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
  headers: async () => new Headers({ "accept-language": "en-US" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const localeState = vi.hoisted(() => ({ locale: "en" as "en" | "ja" }));
vi.mock("next-intl/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl/server")>();
  return { ...actual, getLocale: async () => localeState.locale };
});

let server: MockAiServer;
let reply: () => { status?: number; body?: string } = () => ({ body: completion("A drafted description") });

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
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, reporterId: owner.id, title: "Secret draft title" });
  const key = formatTicketKey(project.key, ticket.number);
  await createAiSettings({ workspaceId: workspace.id, userId: owner.id, baseUrl: server.url, apiKey: "sk-assist-test", enabled: true });
  return { owner, member, outsider, workspace, otherWorkspace, ticket, key };
}

function systemPrompt(): string {
  const request = server.requests.at(-1);
  const body = JSON.parse(request?.body ?? "{}") as { messages?: { role: string; content: string }[]; max_tokens?: number };
  return body.messages?.[0]?.content ?? "";
}

function sentBody(): { messages?: { role: string; content: string }[]; max_tokens?: number } {
  return JSON.parse(server.requests.at(-1)?.body ?? "{}");
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
  reply = () => ({ body: completion("A drafted description") });
  server = await startMockAiServer(() => reply());
});

afterEach(async () => {
  await server.close();
});

describe("assistTicketDescriptionAction", () => {
  it("writes the draft in the user's UI language with the matching token cap", async () => {
    const s = await setup();
    localeState.locale = "ja";
    await login(s.owner);
    const result = await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key });
    expect(result).toEqual({ ok: true, data: { text: "A drafted description" } });
    expect(systemPrompt()).toContain("Write the description in Japanese");
    expect(sentBody().max_tokens).toBe(1200);

    localeState.locale = "en";
    await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key });
    expect(systemPrompt()).toContain("Write the description in English");
    expect(sentBody().max_tokens).toBe(700);
  });

  it("ignores a locale sent in the action input", async () => {
    const s = await setup();
    localeState.locale = "ja";
    await login(s.owner);
    await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key, locale: "en" });
    expect(systemPrompt()).toContain("Write the description in Japanese");
  });

  it("refuses a disabled or missing configuration without calling the provider", async () => {
    const s = await setup();
    await login(s.owner);
    await db.update(workspaceAiSettings).set({ enabled: false });
    const result = await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key });
    expect(result).toMatchObject({ ok: false, error: { code: "validation", key: "ai.notEnabled" } });
    expect(server.requests).toHaveLength(0);
  });

  it("lets a member draft without changing the ticket or writing events", async () => {
    const s = await setup();
    await login(s.member);
    const before = await db.select({ updatedAt: tickets.updatedAt }).from(tickets).where(eq(tickets.id, s.ticket.id));
    const result = await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key });
    expect(result.ok).toBe(true);
    const after = await db.select({ updatedAt: tickets.updatedAt }).from(tickets).where(eq(tickets.id, s.ticket.id));
    expect(after).toEqual(before);
    expect(await db.select({ count: sql<number>`count(*)::int` }).from(ticketEvents)).toEqual([{ count: 0 }]);
  });

  it("returns not found for another workspace", async () => {
    const s = await setup();
    await login(s.outsider);
    const result = await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key });
    expect(result).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(server.requests).toHaveLength(0);
  });

  it("maps provider failures and rate limits", async () => {
    const s = await setup();
    await login(s.owner);
    reply = () => ({ status: 500 });
    expect(await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key })).toMatchObject({
      ok: false,
      error: { code: "upstream", key: "ai.unavailable" },
    });

    await db
      .insert(rateLimits)
      .values({ key: `ai:use:${s.owner.id}`, count: 20, windowStart: new Date() })
      .onConflictDoUpdate({ target: rateLimits.key, set: { count: 20, windowStart: new Date() } });
    expect(await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key })).toMatchObject({
      ok: false,
      error: { code: "rate_limited" },
    });
  });

  it("logs metadata only, never the prompt, completion or key", async () => {
    const s = await setup();
    await login(s.owner);
    const spy = vi.spyOn(logger, "info");
    await assistTicketDescriptionAction({ workspaceId: s.workspace.id, ticketKey: s.key });
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).not.toContain("Secret draft title");
    expect(logged).not.toContain("A drafted description");
    expect(logged).not.toContain("sk-assist-test");
    spy.mockRestore();
  });
});
