import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { decryptSecret } from "@/lib/auth/crypto";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { deliverById } from "@/lib/webhooks/deliver";
import {
  createSubscription,
  deleteSubscription,
  listSubscriptions,
  pingSubscription,
  retryDelivery,
  rotateSubscriptionSecret,
  signPayload,
} from "@/lib/webhooks/service";
import { validateWebhookUrl } from "@/lib/webhooks/url-guard";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherWorkspace = await createWorkspace({ ownerId: member.id });
  const ctxFor = (userId: string, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    workspace,
    otherWorkspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    outsiderCtx: ctxFor(member.id, "owner", otherWorkspace.id),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("webhook subscriptions", () => {
  it("signs payloads with HMAC-SHA256", () => {
    const signature = signPayload("s3cret", "hello");
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(signPayload("s3cret", "hello")).toBe(signature);
    expect(signPayload("other", "hello")).not.toBe(signature);
  });

  it("creates subscriptions with encrypted secrets, owners only", async () => {
    const s = await setup();
    const created = await createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/hook", events: ["ticket.created"] });
    expect(created.subscription).toMatchObject({ url: "https://example.com/hook", events: ["ticket.created"] });
    const [row] = await db.select().from(webhookSubscriptions).where(eq(webhookSubscriptions.id, created.subscription.id));
    expect(row?.secret).not.toContain("agt");
    // Stored secret round-trips through the AES-GCM box and matches the show-once return.
    expect(decryptSecret(row?.secret ?? "")).toBe(created.secret);
    expect(JSON.stringify(await listSubscriptions(s.ownerCtx, s.workspace.id))).not.toContain(created.secret);

    expect((await listSubscriptions(s.ownerCtx, s.workspace.id)).map((sub) => sub.id)).toEqual([created.subscription.id]);
    await expect(
      createSubscription(s.memberCtx, s.workspace.id, { url: "https://example.com/hook", events: ["*"] }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listSubscriptions(s.outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteSubscription(s.ownerCtx, s.otherWorkspace.id, created.subscription.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects private-network targets, cleartext public URLs and unknown events", async () => {
    const s = await setup();
    // URL guard directly (dev env sets AI_ALLOW_PRIVATE_NETWORK=1 for local AI).
    await expect(validateWebhookUrl("http://127.0.0.1:9000/hook", false)).rejects.toBeInstanceOf(ValidationError);
    await expect(validateWebhookUrl("https://example.com/hook", false)).resolves.toMatchObject({
      url: "https://example.com/hook",
      hostname: "example.com",
    });
    await expect(
      createSubscription(s.ownerCtx, s.workspace.id, { url: "http://example.com/hook", events: ["ticket.created"] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/hook", events: ["nope"] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("emission and delivery", () => {
  it("records a pending delivery when a matching ticket is created", async () => {
    const s = await setup();
    const sub = await createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/hook", events: ["ticket.created"] });
    await createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/other", events: ["sprint.completed"] });

    await create(s.ownerCtx, s.workspace.id, { title: "Hooked", projectKey: "ENG", type: "task" });

    const rows = await db.select().from(webhookDeliveries);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ subscriptionId: sub.subscription.id, event: "ticket.created", status: "pending", attempts: 0 });
    expect(rows[0]?.payload).toMatchObject({ title: "Hooked" });
  });

  it("delivers with a verifiable signature and marks 2xx delivered", async () => {
    const s = await setup();
    const sub = await createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/hook", events: ["ticket.created"] });
    await create(s.ownerCtx, s.workspace.id, { title: "Hooked", projectKey: "ENG", type: "task" });
    const [delivery] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.subscriptionId, sub.subscription.id));
    const [stored] = await db.select().from(webhookSubscriptions).where(eq(webhookSubscriptions.id, sub.subscription.id));

    let seen: { url: string; headers: Record<string, string>; body: string } | null = null;
    const result = await deliverById(delivery?.id ?? "", async (target, body, headers) => {
      seen = { url: target.url, headers, body };
      return { status: 204 };
    });
    expect(result).toMatchObject({ status: "delivered", attempts: 1, lastStatusCode: 204 });
    const captured = seen as unknown as { url: string; headers: Record<string, string>; body: string };
    expect(captured.url).toBe("https://example.com/hook");
    expect(captured.headers["x-agile-event"]).toBe("ticket.created");
    expect(captured.headers["x-agile-signature"]).toBe(`sha256=${signPayload(decryptSecret(stored?.secret ?? ""), captured.body)}`);
    expect(JSON.parse(captured.body)).toMatchObject({ event: "ticket.created", data: { title: "Hooked" } });
  });

  it("counts failed attempts and gives up at the cap", async () => {
    const s = await setup();
    await createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/hook", events: ["ticket.created"] });
    await create(s.ownerCtx, s.workspace.id, { title: "Hooked", projectKey: "ENG", type: "task" });
    const [delivery] = await db.select().from(webhookDeliveries);
    const failing = async () => ({ status: 500 });
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const result = await deliverById(delivery?.id ?? "", failing);
      expect(result).toMatchObject({ status: "pending", attempts: attempt, lastStatusCode: 500 });
    }
    const last = await deliverById(delivery?.id ?? "", failing);
    expect(last).toMatchObject({ status: "failed", attempts: 5 });
    // Terminal rows are not retried.
    const again = await deliverById(delivery?.id ?? "", failing);
    expect(again).toMatchObject({ status: "failed", attempts: 5 });
  });
});

describe("secret lifecycle: rotate, ping, retry (A3)", () => {
  it("rotates the signing secret in place; deliveries verify with the new secret only", async () => {
    const s = await setup();
    const created = await createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/hook", events: ["ticket.created"] });
    const rotated = await rotateSubscriptionSecret(s.ownerCtx, s.workspace.id, created.subscription.id);
    expect(rotated.secret).not.toBe(created.secret);
    expect(JSON.stringify(await listSubscriptions(s.ownerCtx, s.workspace.id))).not.toContain(rotated.secret);

    await create(s.ownerCtx, s.workspace.id, { title: "After rotate", projectKey: "ENG", type: "task" });
    const [delivery] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.subscriptionId, created.subscription.id));
    let seenBody = "";
    let seenSignature = "";
    await deliverById(delivery?.id ?? "", async (_target, body, headers) => {
      seenBody = body;
      seenSignature = headers["x-agile-signature"] ?? "";
      return { status: 200 };
    });
    expect(seenSignature).toBe(`sha256=${signPayload(rotated.secret, seenBody)}`);
    expect(seenSignature).not.toBe(`sha256=${signPayload(created.secret, seenBody)}`);

    await expect(rotateSubscriptionSecret(s.memberCtx, s.workspace.id, created.subscription.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(rotateSubscriptionSecret(s.outsiderCtx, s.workspace.id, created.subscription.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("queues a signable ping delivery", async () => {
    const s = await setup();
    const created = await createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/hook", events: ["ticket.created"] });
    const ping = await pingSubscription(s.ownerCtx, s.workspace.id, created.subscription.id);
    expect(ping).toMatchObject({ event: "ping", status: "pending", attempts: 0 });

    let signature = "";
    const delivered = await deliverById(ping.id, async (_target, body, headers) => {
      signature = headers["x-agile-signature"] ?? "";
      expect(JSON.parse(body)).toMatchObject({ event: "ping", data: { ping: true } });
      return { status: 200 };
    });
    expect(delivered.status).toBe("delivered");
    expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);
    await expect(pingSubscription(s.memberCtx, s.workspace.id, created.subscription.id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("manually retries failed deliveries and refuses delivered ones", async () => {
    const s = await setup();
    const created = await createSubscription(s.ownerCtx, s.workspace.id, { url: "https://example.com/hook", events: ["ticket.created"] });
    const ping = await pingSubscription(s.ownerCtx, s.workspace.id, created.subscription.id);
    for (let attempt = 0; attempt < 5; attempt += 1) await deliverById(ping.id, async () => ({ status: 500 }));

    const retried = await retryDelivery(s.ownerCtx, s.workspace.id, ping.id);
    expect(retried).toMatchObject({ status: "pending", attempts: 0 });

    await deliverById(ping.id, async () => ({ status: 200 }));
    await expect(retryDelivery(s.ownerCtx, s.workspace.id, ping.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(retryDelivery(s.memberCtx, s.workspace.id, ping.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(retryDelivery(s.outsiderCtx, s.workspace.id, ping.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
