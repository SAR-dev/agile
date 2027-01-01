import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTokenAction, revokeTokenAction } from "@/app/actions/api";
import {
  createSubscriptionAction,
  deleteSubscriptionAction,
  pingSubscriptionAction,
  retryDeliveryAction,
  rotateSubscriptionSecretAction,
} from "@/app/actions/webhooks";
import { db } from "@/db/index";
import { apiTokens, webhookSubscriptions } from "@/db/schema/api";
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
vi.mock("@/lib/webhooks/url-guard", () => ({
  validateWebhookUrl: async (url: string) => ({ url, hostname: new URL(url).hostname, address: "93.184.216.34", family: 4 }),
}));
vi.mock("pg-boss", () => ({
  default: class {
    async start() {}
    async createQueue() {}
    async send() {
      return "job-1";
    }
  },
}));

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.clear();
  state.jar.set(SESSION_COOKIE, token);
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  return { owner, member, outsider, workspace };
}

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

describe("webhook subscription actions", () => {
  it("owner creates, rotates and deletes; member/outsider/signed-out are refused", async () => {
    const s = await setup();
    const input = { slug: s.workspace.slug, url: "https://example.com/hook", events: ["ticket.created"] };

    expect((await createSubscriptionAction(input)).ok).toBe(false);
    await signInAs(s.member.id);
    expect((await createSubscriptionAction(input)).ok).toBe(false);
    await signInAs(s.outsider.id);
    expect((await createSubscriptionAction(input)).ok).toBe(false);
    expect(await db.select().from(webhookSubscriptions)).toEqual([]);

    await signInAs(s.owner.id);
    const created = await createSubscriptionAction(input);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.secret).toBeTruthy();

    const rotated = await rotateSubscriptionSecretAction({ slug: s.workspace.slug, id: created.data.subscription.id });
    expect(rotated.ok && rotated.data.secret !== created.data.secret).toBe(true);

    expect((await pingSubscriptionAction({ slug: s.workspace.slug, id: crypto.randomUUID() })).ok).toBe(false);
    expect((await retryDeliveryAction({ slug: s.workspace.slug, id: crypto.randomUUID() })).ok).toBe(false);

    expect((await deleteSubscriptionAction({ slug: s.workspace.slug, id: created.data.subscription.id })).ok).toBe(true);
    expect(await db.select().from(webhookSubscriptions)).toEqual([]);
  });

  it("rejects invalid input without writing", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    expect((await createSubscriptionAction({ slug: s.workspace.slug, url: " ", events: [] })).ok).toBe(false);
    expect(await db.select().from(webhookSubscriptions)).toEqual([]);
  });
});

describe("API token actions", () => {
  it("owner creates (secret shown once) and revokes; others are refused", async () => {
    const s = await setup();
    const input = { slug: s.workspace.slug, name: "CI", scopes: ["read"] };

    expect((await createTokenAction(input)).ok).toBe(false);
    await signInAs(s.member.id);
    expect((await createTokenAction(input)).ok).toBe(false);
    await signInAs(s.outsider.id);
    expect((await createTokenAction(input)).ok).toBe(false);
    expect(await db.select().from(apiTokens)).toEqual([]);

    await signInAs(s.owner.id);
    const created = await createTokenAction(input);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.plainToken).toBeTruthy();
    const [row] = await db.select().from(apiTokens);
    expect(row?.tokenHash).not.toContain(created.data.plainToken);

    const revoked = await revokeTokenAction({ slug: s.workspace.slug, id: created.data.id });
    expect(revoked.ok && revoked.data.revokedAt !== null).toBe(true);
  });

  it("rejects invalid scopes without writing", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    expect((await createTokenAction({ slug: s.workspace.slug, name: "CI", scopes: ["admin"] })).ok).toBe(false);
    expect(await db.select().from(apiTokens)).toEqual([]);
  });
});
