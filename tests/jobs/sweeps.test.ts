import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRuns, webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { attachments } from "@/db/schema/attachments";
import { loginCodes, rateLimits } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { encryptSecret } from "@/lib/auth/crypto";
import { runCleanup, runOrphanAttachmentCleanup } from "@/lib/jobs/cleanup";
import { deliverDueWebhooks } from "@/lib/webhooks/deliver";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
// DNS is not available to every test runner; the URL guard has its own tests.
vi.mock("@/lib/webhooks/url-guard", () => ({
  validateWebhookUrl: async (url: string) => ({ url, hostname: new URL(url).hostname, address: "93.184.216.34", family: 4 }),
}));

const AT = new Date("2026-12-08T12:00:00Z");
const hoursAgo = (h: number) => new Date(AT.getTime() - h * 3_600_000);
const daysAgo = (d: number) => new Date(AT.getTime() - d * 86_400_000);

beforeEach(async () => {
  await resetTestDb();
});

describe("runCleanup", () => {
  it("deletes expired codes and stale rate limits, keeps fresh rows", async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const freshToken = `fresh-code-${suffix}`;
    await db.insert(loginCodes).values([
      { email: "old@example.test", codeHash: "x", tokenHash: `old-code-${suffix}`, expiresAt: daysAgo(8) },
      { email: "fresh@example.test", codeHash: "y", tokenHash: freshToken, expiresAt: daysAgo(1) },
    ]);
    await db.insert(rateLimits).values([
      { key: `old-key-${suffix}`, count: 3, windowStart: hoursAgo(3) },
      { key: `fresh-key-${suffix}`, count: 1, windowStart: hoursAgo(1) },
    ]);

    const result = await runCleanup(AT);
    expect(result.codes).toBe(1);
    expect(result.limits).toBe(1);
    const remaining = await db.select({ tokenHash: loginCodes.tokenHash }).from(loginCodes).where(eq(loginCodes.tokenHash, freshToken));
    expect(remaining.map((row) => row.tokenHash)).toEqual([freshToken]);
  });

  it("prunes old notifications, webhook deliveries and automation runs, keeping recent rows", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const [subscription] = await db
      .insert(webhookSubscriptions)
      .values({
        workspaceId: workspace.id,
        url: "https://example.com/hook",
        events: ["*"],
        secret: encryptSecret("s"),
        createdBy: owner.id,
      })
      .returning();
    if (!subscription) throw new Error("subscription insert failed");

    await db.insert(notifications).values([
      { userId: owner.id, workspaceId: workspace.id, type: "assigned", createdAt: daysAgo(91) },
      { userId: owner.id, workspaceId: workspace.id, type: "assigned", createdAt: daysAgo(10) },
    ]);
    await db.insert(webhookDeliveries).values([
      { subscriptionId: subscription.id, workspaceId: workspace.id, event: "ticket.created", payload: {}, createdAt: daysAgo(31) },
      { subscriptionId: subscription.id, workspaceId: workspace.id, event: "ticket.created", payload: {}, createdAt: daysAgo(1) },
    ]);
    await db.insert(automationRuns).values([
      { workspaceId: workspace.id, ruleName: "old", trigger: "manual", status: "succeeded", createdAt: daysAgo(181) },
      { workspaceId: workspace.id, ruleName: "fresh", trigger: "manual", status: "succeeded", createdAt: daysAgo(1) },
    ]);

    const result = await runCleanup(AT);
    expect(result.notifications).toBe(1);
    expect(result.webhookDeliveries).toBe(1);
    expect(result.automationRuns).toBe(1);

    expect((await db.select({ type: notifications.type }).from(notifications)).map((r) => r.type)).toEqual(["assigned"]);
    expect((await db.select({ createdAt: webhookDeliveries.createdAt }).from(webhookDeliveries)).length).toBe(1);
    expect((await db.select({ ruleName: automationRuns.ruleName }).from(automationRuns)).map((r) => r.ruleName)).toEqual(["fresh"]);
  });
});

describe("runOrphanAttachmentCleanup", () => {
  it("deletes pending orphans and soft-deleted rows via the object remover, spares recent uploads", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
    const base = { workspaceId: workspace.id, uploaderId: owner.id, ticketId: ticket.id, mimeType: "text/plain", sizeBytes: 12 };
    await db.insert(attachments).values([
      { ...base, filename: "stale.txt", storageKey: "stale-key", status: "pending", createdAt: hoursAgo(2) },
      { ...base, filename: "fresh.txt", storageKey: "fresh-key", status: "pending", createdAt: hoursAgo(0.5) },
      { ...base, filename: "gone.txt", storageKey: "gone-key", status: "ready", createdAt: daysAgo(2), deletedAt: daysAgo(2) },
    ]);

    const removed: string[] = [];
    const result = await runOrphanAttachmentCleanup(AT, async (key) => {
      removed.push(key);
    });
    expect(result).toEqual({ objects: 2, rows: 2 });
    // Thumbnail variants are removed alongside their originals.
    expect(removed.sort()).toEqual(["gone-key", "gone-key.thumb.webp", "stale-key", "stale-key.thumb.webp"]);
    const remaining = await db.select({ storageKey: attachments.storageKey }).from(attachments);
    expect(remaining.map((row) => row.storageKey)).toEqual(["fresh-key"]);
  });
});

describe("deliverDueWebhooks", () => {
  it("attempts pending deliveries oldest-first and reports the ledger outcome", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    const [subscription] = await db
      .insert(webhookSubscriptions)
      .values({
        workspaceId: workspace.id,
        url: "https://example.com/hook",
        events: ["*"],
        secret: encryptSecret("signing-secret"),
        createdBy: owner.id,
      })
      .returning();
    const [delivery] = await db
      .insert(webhookDeliveries)
      .values({
        subscriptionId: subscription?.id ?? "",
        workspaceId: workspace.id,
        event: "ticket.created",
        payload: { key: "ENG-1" },
        status: "pending",
      })
      .returning();

    const okPost = async () => ({ status: 200 });
    expect(await deliverDueWebhooks(25, okPost)).toEqual({ attempted: 1, delivered: 1, failed: 0 });
    const [stored] = await db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.id, delivery?.id ?? ""));
    expect(stored?.status).toBe("delivered");

    // Nothing left pending: a second sweep is a no-op.
    expect(await deliverDueWebhooks(25, okPost)).toEqual({ attempted: 0, delivered: 0, failed: 0 });
  });
});
