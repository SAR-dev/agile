import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRuns, webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { loginCodes, sessions } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { encryptSecret, newToken, sha256Hex } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import type { Ctx } from "@/lib/permissions/can";
import { ensureBucket } from "@/lib/storage/s3";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

/**
 * Direct handler tests for the plain-CJS worker (worker.js). The worker's
 * pg Pool is built from process.env at module load, so the suite re-requires
 * the module with DATABASE_URL pointed at the test database first — the
 * handlers then exercise the real schema, never the dev database.
 */

type WorkerModule = {
  handleEmail: (jobs: { id: string; data: unknown }[]) => Promise<void>;
  handleCleanup: () => Promise<void>;
  handleOrphanAttachments: () => Promise<void>;
  handleWebhookDeliver: (jobs: { id: string; data: { deliveryId: string } }[]) => Promise<void>;
  assertWebhookUrl: (raw: string) => Promise<{ address: string }>;
};

let worker: WorkerModule;

function loadWorker(): WorkerModule {
  const resolved = require.resolve("../../worker.js");
  delete (require as unknown as { cache: Record<string, unknown> }).cache[resolved];
  return require("../../worker.js") as WorkerModule;
}

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", env.TEST_DATABASE_URL);
  vi.stubEnv("RUSTFS_BUCKET", env.RUSTFS_BUCKET);
  vi.stubEnv("AI_ALLOW_PRIVATE_NETWORK", "1");
  worker = loadWorker();
  await ensureBucket();
});

afterAll(() => {
  vi.unstubAllEnvs();
  const resolved = require.resolve("../../worker.js");
  delete (require as unknown as { cache: Record<string, unknown> }).cache[resolved];
});

beforeEach(async () => {
  await resetTestDb();
});

async function setupWorkspace() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  return { owner, workspace, ctx };
}

describe("worker handleEmail validation", () => {
  it("rejects malformed job data before any send attempt", async () => {
    await expect(worker.handleEmail([{ id: "1", data: null }])).rejects.toThrow("job data must be an object");
    await expect(worker.handleEmail([{ id: "1", data: { to: "a@b.c" } }])).rejects.toThrow("must all be strings");
  });
});

describe("worker handleCleanup", () => {
  it("prunes expired codes, sessions and old page views, keeping fresh rows", async () => {
    const { owner, workspace, ctx } = await setupWorkspace();
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await db.insert(loginCodes).values([
      { email: "stale@example.test", codeHash: "stale", tokenHash: sha256Hex(newToken()), expiresAt: eightDaysAgo },
      { email: "fresh@example.test", codeHash: "fresh", tokenHash: sha256Hex(newToken()), expiresAt: new Date(Date.now() + 60_000) },
    ]);
    await db.insert(sessions).values([
      { userId: owner.id, tokenHash: sha256Hex(newToken()), expiresAt: eightDaysAgo },
      { userId: owner.id, tokenHash: sha256Hex(newToken()), expiresAt: new Date(Date.now() + 60_000) },
    ]);

    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const space = await createSpace(ctx, workspace.id, { key: "docs", name: "Docs", description: "" });
    const page = await createPage(ctx, workspace.id, space.key, { title: "Old page" });
    const { pageDailyViews } = await import("@/db/schema/wiki");
    await db.insert(pageDailyViews).values([
      { pageId: page.id, day: "2024-01-01", views: 3 },
      { pageId: page.id, day: new Date().toISOString().slice(0, 10), views: 1 },
    ]);
    expect(project.id).toBeTruthy();

    await worker.handleCleanup();

    // login_codes is not truncated by resetTestDb (other suites leave rows),
    // so assert on this test's own rows rather than global counts.
    const remainingCodes = await db.select().from(loginCodes);
    expect(remainingCodes.some((row) => row.email === "stale@example.test")).toBe(false);
    expect(remainingCodes.some((row) => row.email === "fresh@example.test")).toBe(true);
    expect(await db.select().from(sessions)).toHaveLength(1);
    const views = await db.select().from(pageDailyViews);
    expect(views).toHaveLength(1);
    expect(views[0]?.views).toBe(1);
  });

  it("prunes old notifications, webhook deliveries and automation runs, keeping fresh rows", async () => {
    const { owner, workspace } = await setupWorkspace();
    const [subscription] = await db
      .insert(webhookSubscriptions)
      .values({ workspaceId: workspace.id, url: "https://example.com/hook", secret: encryptSecret("s"), createdBy: owner.id })
      .returning();
    if (!subscription) throw new Error("subscription insert failed");
    const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

    await db.insert(notifications).values([
      { userId: owner.id, workspaceId: workspace.id, type: "assigned", createdAt: daysAgo(91) },
      { userId: owner.id, workspaceId: workspace.id, type: "assigned", createdAt: daysAgo(1) },
    ]);
    await db.insert(webhookDeliveries).values([
      { subscriptionId: subscription.id, workspaceId: workspace.id, event: "ticket.created", payload: {}, createdAt: daysAgo(31) },
      { subscriptionId: subscription.id, workspaceId: workspace.id, event: "ticket.created", payload: {}, createdAt: daysAgo(1) },
    ]);
    await db.insert(automationRuns).values([
      { workspaceId: workspace.id, ruleName: "old", trigger: "manual", status: "succeeded", createdAt: daysAgo(181) },
      { workspaceId: workspace.id, ruleName: "fresh", trigger: "manual", status: "succeeded", createdAt: daysAgo(1) },
    ]);

    await worker.handleCleanup();

    expect(await db.select().from(notifications)).toHaveLength(1);
    expect(await db.select().from(webhookDeliveries)).toHaveLength(1);
    expect((await db.select().from(automationRuns)).map((row) => row.ruleName)).toEqual(["fresh"]);
  });
});

describe("worker handleOrphanAttachments", () => {
  it("hard-deletes stale pending rows (and their objects) but keeps fresh uploads", async () => {
    const { owner, workspace } = await setupWorkspace();
    const { attachments } = await import("@/db/schema/attachments");
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const { createTicket } = await import("../factories/tickets");
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const [stale] = await db
      .insert(attachments)
      .values({
        workspaceId: workspace.id,
        uploaderId: owner.id,
        ticketId: ticket.id,
        filename: "stale.bin",
        mimeType: "application/octet-stream",
        sizeBytes: 10,
        storageKey: `${workspace.id}/stale-orphan.bin`,
        status: "pending",
        createdAt: twoHoursAgo,
      })
      .returning();
    const [fresh] = await db
      .insert(attachments)
      .values({
        workspaceId: workspace.id,
        uploaderId: owner.id,
        ticketId: ticket.id,
        filename: "fresh.bin",
        mimeType: "application/octet-stream",
        sizeBytes: 10,
        storageKey: `${workspace.id}/fresh-orphan.bin`,
        status: "pending",
      })
      .returning();
    if (!stale || !fresh) throw new Error("attachment inserts failed");

    await worker.handleOrphanAttachments();

    const rows = await db.select().from(attachments);
    expect(rows.map((row) => row.id)).toEqual([fresh.id]);
  });
});

describe("worker feedback photo cleanup", () => {
  it("removes stale pending rows and marks old unposted photos as deleted", async () => {
    const owner = await createUser();
    const { feedbackPhotos } = await import("@/db/schema/feedback");
    const photo = (name: string, status: "pending" | "ready", hoursAgo: number) => ({
      uploaderId: owner.id,
      filename: name,
      mimeType: "image/png",
      sizeBytes: 10,
      storageKey: `feedback/${owner.id}/${name}`,
      status,
      createdAt: new Date(Date.now() - hoursAgo * 3_600_000),
    });
    await db.insert(feedbackPhotos).values([photo("stale", "pending", 2), photo("fresh", "pending", 0), photo("unposted", "ready", 25)]);

    await worker.handleOrphanAttachments();

    const rows = await db.select().from(feedbackPhotos);
    expect(rows.map((row) => [row.filename, row.deletedAt !== null]).sort()).toEqual([
      ["fresh", false],
      ["unposted", true],
    ]);
  });
});

describe("worker assertWebhookUrl", () => {
  it("rejects non-http schemes and credentialed URLs", async () => {
    await expect(worker.assertWebhookUrl("ftp://127.0.0.1/hook")).rejects.toThrow("http or https");
    await expect(worker.assertWebhookUrl("http://user:pass@127.0.0.1/hook")).rejects.toThrow("credentials");
  });

  it("rejects private addresses unless AI_ALLOW_PRIVATE_NETWORK is on", async () => {
    vi.stubEnv("AI_ALLOW_PRIVATE_NETWORK", "");
    await expect(worker.assertWebhookUrl("http://127.0.0.1:9/hook")).rejects.toThrow("private address");
    vi.stubEnv("AI_ALLOW_PRIVATE_NETWORK", "1");
    const target = await worker.assertWebhookUrl("http://127.0.0.1:9/hook");
    expect(target.address).toBe("127.0.0.1");
  });
});

describe("worker handleWebhookDeliver", () => {
  async function setupDelivery(url: string) {
    const { owner, workspace } = await setupWorkspace();
    const [subscription] = await db
      .insert(webhookSubscriptions)
      .values({ workspaceId: workspace.id, url, secret: encryptSecret("test-secret"), createdBy: owner.id })
      .returning();
    if (!subscription) throw new Error("subscription insert failed");
    const [delivery] = await db
      .insert(webhookDeliveries)
      .values({ subscriptionId: subscription.id, workspaceId: workspace.id, event: "ticket.created", payload: { ok: true } })
      .returning();
    if (!delivery) throw new Error("delivery insert failed");
    return { delivery };
  }

  it("settles a refused delivery as a pending attempt with attempts incremented", async () => {
    const { delivery } = await setupDelivery("http://127.0.0.1:9/hook");
    await expect(worker.handleWebhookDeliver([{ id: "job-1", data: { deliveryId: delivery.id } }])).rejects.toThrow();
    const [row] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, delivery.id));
    expect(row?.attempts).toBe(1);
    expect(row?.status).toBe("pending");
    expect(row?.lastError).toBeTruthy();
  });

  it("claims each delivery once under concurrency (attempts CAS): exactly one send", async () => {
    const { createServer } = await import("node:http");
    let hits = 0;
    const server = createServer((_req, res) => {
      hits += 1;
      // Delay keeps the first caller's claim window open while the second races it.
      setTimeout(() => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
      }, 250);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no local port");
      const { delivery } = await setupDelivery(`http://127.0.0.1:${address.port}/hook`);
      const job = { id: "job-1", data: { deliveryId: delivery.id } };
      const results = await Promise.allSettled([worker.handleWebhookDeliver([job]), worker.handleWebhookDeliver([job])]);
      expect(results.every((r) => r.status === "fulfilled")).toBe(true);
      expect(hits).toBe(1);
      const [row] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, delivery.id));
      expect(row?.attempts).toBe(1);
      expect(row?.status).toBe("delivered");
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
