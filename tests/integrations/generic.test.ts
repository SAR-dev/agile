import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { db } from "@/db/index";
import { automationRuns } from "@/db/schema/api";
import { comments } from "@/db/schema/comments";
import { rateLimits } from "@/db/schema/identity";
import { createRule } from "@/lib/automations/service";
import { createIntegrationEndpoint } from "@/lib/integrations/endpoints";
import { parseGenericPayload } from "@/lib/integrations/generic";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: owner.id, role: "owner" }).catch(() => undefined);
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const endpoint = await createIntegrationEndpoint(ownerCtx, workspace.id, { provider: "generic", name: "Monitor" });
  return { owner, workspace, ownerCtx, endpoint };
}

function genericRequest(token: string, delivery: string, payload: Record<string, unknown>) {
  return new Request("http://localhost/api/integrations/generic", {
    method: "POST",
    headers: { "content-type": "application/json", "x-agile-token": token, "x-agile-delivery-id": delivery },
    body: JSON.stringify(payload),
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("generic webhook trigger (G9)", () => {
  it("flattens scalar payload fields and drops nested ones", () => {
    expect(parseGenericPayload({ source: "monitor", count: 3, nested: { a: 1 }, ticketKey: "ENG-1" })).toEqual({
      ticketKey: "ENG-1",
      fields: { source: "monitor", count: 3, ticketKey: "ENG-1" },
    });
    expect(parseGenericPayload("nope")).toBeNull();
  });

  it("fires ticket actions when the payload resolves an ticket, deduped by delivery id", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Monitor alert",
      trigger: "webhook.received",
      conditions: [{ field: "source", op: "eq", value: "monitor" }],
      actions: [{ type: "set_status", status: "in_progress" }],
    });
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Alert me", type: "task" });

    const payload = { source: "monitor", ticketKey: ticket.key };
    const res = await POST(genericRequest(s.endpoint.secret, "g9-1", payload), { params: Promise.resolve({ provider: "generic" }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, matched: 1 });
    expect((await getByKey(s.ownerCtx, s.workspace.id, ticket.key)).status).toBe("in_progress");

    const dup = await POST(genericRequest(s.endpoint.secret, "g9-1", payload), { params: Promise.resolve({ provider: "generic" }) });
    expect(await dup.json()).toMatchObject({ deduplicated: true });
    const runs = await db.select().from(automationRuns).where(eq(automationRuns.trigger, "webhook.received"));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: "succeeded", ticketKey: ticket.key });
  });

  it("ticket-less payloads only re-emit, recorded as partial runs", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Relay",
      trigger: "webhook.received",
      conditions: [],
      actions: [
        { type: "set_status", status: "done" },
        { type: "call_webhook", event: "monitor.alert" },
      ],
    });
    const res = await POST(genericRequest(s.endpoint.secret, "g9-2", { source: "monitor" }), {
      params: Promise.resolve({ provider: "generic" }),
    });
    expect(res.status).toBe(200);
    const runs = await db
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.trigger, "webhook.received"))
      .orderBy(desc(automationRuns.createdAt));
    expect(runs[0]?.status).toBe("partial");
    expect(await db.select().from(comments)).toEqual([]);
  });

  it("rejects bad tokens and rate-limits floods", async () => {
    const s = await setup();
    const bad = await POST(genericRequest("wrong", "g9-3", { source: "monitor" }), { params: Promise.resolve({ provider: "generic" }) });
    expect(bad.status).toBe(401);

    // Pre-fill the minute window at the cap, then the next delivery is 429.
    await db.insert(rateLimits).values({ key: `webhook:${s.endpoint.id}`, count: 300, windowStart: new Date() });
    const limited = await POST(genericRequest(s.endpoint.secret, "g9-4", { source: "monitor" }), {
      params: Promise.resolve({ provider: "generic" }),
    });
    expect(limited.status).toBe(429);
  });
});

describe("ambiguous webhook secrets", () => {
  it("refuses delivery when two enabled endpoints share a secret", async () => {
    const s = await setup();
    const otherOwner = await createUser({ name: "Other Owner" });
    const otherWorkspace = await createWorkspace({ ownerId: otherOwner.id });
    const otherCtx: Ctx = {
      userId: otherOwner.id,
      memberships: new Map([[otherWorkspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    const other = await createIntegrationEndpoint(otherCtx, otherWorkspace.id, { provider: "generic", name: "Copy" });
    // Force the collision the receiver must not resolve arbitrarily.
    const { encryptSecret } = await import("@/lib/auth/crypto");
    const { integrationEndpoints } = await import("@/db/schema/api");
    await db
      .update(integrationEndpoints)
      .set({ secret: encryptSecret(s.endpoint.secret) })
      .where(eq(integrationEndpoints.id, other.id));

    const res = await POST(genericRequest(s.endpoint.secret, "g9-ambiguous", { source: "monitor" }), {
      params: Promise.resolve({ provider: "generic" }),
    });
    expect(res.status).toBe(401);
  });
});
