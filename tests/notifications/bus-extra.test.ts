import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema/identity";
import { ticketWatchers } from "@/db/schema/tickets";
import { enqueueEmail, filterViewableByUser, HEAVY_WATCHER_THRESHOLD, isHeavyWatcher } from "@/lib/notifications/bus";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

const mocks = vi.hoisted(() => ({
  sendJob: vi.fn(async (_data?: unknown, _opts?: unknown) => "job-1"),
  sendRawEmail: vi.fn(async (_to?: unknown, _opts?: unknown) => true),
}));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("@/lib/jobs/boss", () => ({ sendJob: (data: unknown, opts: unknown) => mocks.sendJob(data, opts) }));
vi.mock("@/lib/email", () => ({
  sendRawEmail: (to: unknown, opts: unknown) => mocks.sendRawEmail(to, opts),
  sendNotificationEmail: vi.fn(),
}));

beforeEach(async () => {
  await resetTestDb();
  mocks.sendJob.mockClear();
});

describe("notification bus helpers", () => {
  it("detects heavy watchers against the threshold", async () => {
    const user = await createUser();
    expect(await isHeavyWatcher(user.id)).toBe(false);
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    for (let i = 0; i < HEAVY_WATCHER_THRESHOLD; i += 1) {
      const ticket = await createTicket({ projectId: project.id, number: i + 1, title: `T${i}` });
      await db.insert(ticketWatchers).values({ ticketId: ticket.id, userId: user.id }).onConflictDoNothing();
    }
    expect(await isHeavyWatcher(user.id)).toBe(true);
  });

  it("queues email through pg-boss and reports success", async () => {
    expect(await enqueueEmail({ to: "a@example.test", subject: "Hello", text: "Body", html: "<p>Body</p>" })).toBe(true);
    expect(mocks.sendJob).toHaveBeenCalledTimes(1);
  });

  it("filters out rows for users outside the workspace", async () => {
    const outsider = await createUser();
    const viewable = await filterViewableByUser(outsider.id, [
      { id: "n1", workspaceId: "00000000-0000-4000-8000-000000000010", ticketId: null, pageId: null },
    ]);
    expect([...viewable]).toEqual([]);
  });

  it("skips deactivated recipients in notifyUser", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const deactivated = await createUser();
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, deactivated.id));
    await expect(
      import("@/lib/notifications/bus").then(({ notifyUser }) =>
        notifyUser({ userId: deactivated.id, workspaceId: workspace.id, actorId: owner.id, type: "assigned" }),
      ),
    ).resolves.toBeUndefined();
  });
});
