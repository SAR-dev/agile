import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { apiTokens } from "@/db/schema/api";
import { attachments } from "@/db/schema/attachments";
import { comments } from "@/db/schema/comments";
import { sessions, users } from "@/db/schema/identity";
import { tickets } from "@/db/schema/tickets";
import { pageDailyViews, pages, pageVersions, spaces } from "@/db/schema/wiki";
import {
  getActivitySummary,
  getContentActivity,
  getStaleApiTokens,
  getStorageActivity,
  getWikiActivity,
  listRecentSessions,
} from "@/lib/admin/activity";
import { NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { createComment } from "../factories/comments";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const AS_OF = new Date("2026-06-15T12:00:00.000Z");
const DAY_MS = 86_400_000;
const daysBefore = (days: number) => new Date(AS_OF.getTime() - days * DAY_MS);

async function makeAdmin(): Promise<{ ctx: Ctx; userId: string }> {
  const user = await createUser({ name: "Activity Admin" });
  await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, user.id));
  return {
    ctx: { userId: user.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set(), systemRole: "admin" },
    userId: user.id,
  };
}

async function setLastLogin(userId: string, at: Date | null): Promise<void> {
  await db.update(users).set({ lastLoginAt: at }).where(eq(users.id, userId));
}

async function insertSession(
  userId: string,
  input: { createdAt: Date; lastSeenAt: Date | null; revokedAt?: Date | null; expiresAt?: Date },
): Promise<void> {
  await db.insert(sessions).values({
    userId,
    tokenHash: crypto.randomUUID(),
    expiresAt: input.expiresAt ?? daysBefore(-30),
    createdAt: input.createdAt,
    lastSeenAt: input.lastSeenAt,
    revokedAt: input.revokedAt ?? null,
    userAgent: "Activity Test Agent",
    ip: "203.0.113.7",
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("admin activity", () => {
  it("rejects non-admins as not found", async () => {
    const member = await createUser();
    const memberCtx: Ctx = {
      userId: member.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(getActivitySummary(memberCtx, AS_OF)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listRecentSessions(memberCtx, AS_OF)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getWikiActivity(memberCtx, AS_OF)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getStaleApiTokens(memberCtx, AS_OF)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("counts active users by window, sign-ins, and dormant accounts", async () => {
    const { ctx, userId: adminId } = await makeAdmin();
    await setLastLogin(adminId, AS_OF);

    const recent = await createUser({ name: "Recent" });
    const lastWeek = await createUser({ name: "Last Week" });
    const lastMonth = await createUser({ name: "Last Month" });
    const neverUser = await createUser({ name: "Never" });
    const oldUser = await createUser({ name: "Old" });

    await insertSession(recent.id, { createdAt: AS_OF, lastSeenAt: AS_OF });
    await insertSession(lastWeek.id, { createdAt: daysBefore(3), lastSeenAt: daysBefore(3) });
    await insertSession(lastMonth.id, { createdAt: daysBefore(40), lastSeenAt: daysBefore(40) });
    await setLastLogin(recent.id, AS_OF);
    await setLastLogin(lastWeek.id, daysBefore(3));
    await setLastLogin(lastMonth.id, daysBefore(40));
    await setLastLogin(oldUser.id, daysBefore(100));

    const summary = await getActivitySummary(ctx, AS_OF);
    expect(summary.activeUsers1d).toBe(1);
    expect(summary.activeUsers7d).toBe(2);
    expect(summary.activeUsers30d).toBe(2);
    expect(summary.signIns30d).toBe(2);
    expect(summary.dormantCount).toBe(2);
    expect(summary.dormantUsers[0]?.id).toBe(neverUser.id);
    expect(summary.dormantUsers[0]?.lastLoginAt).toBeNull();
    expect(summary.dormantUsers.map((user) => user.id)).toContain(oldUser.id);
  });

  it("lists recent live sessions newest first, excluding revoked and expired ones", async () => {
    const { ctx } = await makeAdmin();
    const userA = await createUser({ name: "Session A" });
    const userB = await createUser({ name: "Session B" });
    await insertSession(userA.id, { createdAt: daysBefore(1), lastSeenAt: daysBefore(1) });
    await insertSession(userB.id, { createdAt: AS_OF, lastSeenAt: AS_OF, revokedAt: AS_OF }); // newest, but revoked
    await insertSession(userA.id, {
      createdAt: daysBefore(2),
      lastSeenAt: daysBefore(2),
      expiresAt: daysBefore(1),
    });

    const rows = await listRecentSessions(ctx, AS_OF);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userName).toBe("Session A");
    expect(rows[0]?.ip).toBe("203.0.113.7");
    expect(rows[0]?.userAgent).toBe("Activity Test Agent");

    await db.update(sessions).set({ revokedAt: AS_OF }).where(eq(sessions.userId, userB.id));
    const afterRevoke = await listRecentSessions(ctx, AS_OF);
    expect(afterRevoke).toHaveLength(1);
  });

  it("ranks wiki pages and spaces by 30-day views and finds never-viewed published pages", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser({ name: "Wiki Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    const [space] = await db
      .insert(spaces)
      .values({ workspaceId: workspace.id, key: "DOCS", name: "Docs", createdBy: owner.id })
      .returning();
    if (!space) throw new Error("space missing");

    async function makePage(title: string, published: boolean) {
      const [page] = await db.insert(pages).values({ spaceId: space.id, title, createdBy: owner.id, rank: "a0" }).returning();
      if (!page) throw new Error("page missing");
      if (published) {
        const [version] = await db
          .insert(pageVersions)
          .values({ pageId: page.id, versionNumber: 1, title, contentJson: {}, authorId: owner.id })
          .returning();
        if (!version) throw new Error("version missing");
        await db.update(pages).set({ currentVersionId: version.id }).where(eq(pages.id, page.id));
      }
      return page;
    }

    const viewed = await makePage("Viewed Page", true);
    const never = await makePage("Never Viewed", true);
    await makePage("Draft Only", false);
    await db.insert(pageDailyViews).values([
      { pageId: viewed.id, day: "2026-06-14", views: 3 },
      { pageId: viewed.id, day: "2026-06-05", views: 2 },
      { pageId: viewed.id, day: "2026-05-01", views: 100 },
    ]);

    const wiki = await getWikiActivity(ctx, AS_OF);
    expect(wiki.topPages).toHaveLength(1);
    expect(wiki.topPages[0]?.title).toBe("Viewed Page");
    expect(wiki.topPages[0]?.views).toBe(5);
    expect(wiki.topSpaces[0]?.views).toBe(5);
    expect(wiki.neverViewedCount).toBe(1);
    expect(wiki.neverViewedPages.map((page) => page.title)).toEqual(["Never Viewed"]);
    expect(never.id).toBeTruthy();
  });

  it("buckets content by week and ranks workspaces by non-deleted tickets", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser({ name: "Content Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ACT" });
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
    const deleted = await createTicket({ projectId: project.id, reporterId: owner.id });
    const comment = await createComment({ ticketId: ticket.id, authorId: owner.id });

    const asOf = now();
    const thisWeek = new Date(asOf.getTime() - 2 * DAY_MS);
    const lastWeek = new Date(asOf.getTime() - 9 * DAY_MS);
    await db.update(tickets).set({ createdAt: thisWeek }).where(eq(tickets.id, ticket.id));
    await db.update(tickets).set({ createdAt: thisWeek, deletedAt: asOf }).where(eq(tickets.id, deleted.id));
    await db.update(comments).set({ createdAt: lastWeek }).where(eq(comments.id, comment.id));

    const content = await getContentActivity(ctx, asOf);
    expect(content.weeks.reduce((sum, row) => sum + row.tickets, 0)).toBe(1);
    expect(content.weeks.reduce((sum, row) => sum + row.comments, 0)).toBe(1);
    expect(content.workspaceRanking[0]?.id).toBe(workspace.id);
    expect(content.workspaceRanking[0]?.tickets).toBe(1);
    expect(content.workspaceRanking[0]?.members).toBeGreaterThanOrEqual(1);
  });

  it("sums ready attachment storage per workspace and lists the largest files", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser({ name: "Storage Owner" });
    const workspaceA = await createWorkspace({ ownerId: owner.id });
    const workspaceB = await createWorkspace({ ownerId: owner.id });

    const projectA = await createProject({ workspaceId: workspaceA.id, key: "STA" });
    const ticketA = await createTicket({ projectId: projectA.id, reporterId: owner.id });
    const projectB = await createProject({ workspaceId: workspaceB.id, key: "STB" });
    const ticketB = await createTicket({ projectId: projectB.id, reporterId: owner.id });
    async function addAttachment(workspaceId: string, filename: string, sizeBytes: number, status = "ready", deleted = false) {
      await db.insert(attachments).values({
        workspaceId,
        uploaderId: owner.id,
        ticketId: workspaceId === workspaceA.id ? ticketA.id : ticketB.id,
        filename,
        mimeType: "text/plain",
        sizeBytes,
        storageKey: `activity-test/${crypto.randomUUID()}`,
        status: status as "ready",
        deletedAt: deleted ? AS_OF : null,
      });
    }

    await addAttachment(workspaceA.id, "a.txt", 100);
    await addAttachment(workspaceA.id, "b.txt", 50);
    await addAttachment(workspaceA.id, "pending.bin", 999, "pending");
    await addAttachment(workspaceB.id, "big.bin", 300);
    await addAttachment(workspaceB.id, "gone.txt", 500, "ready", true);

    const storage = await getStorageActivity(ctx);
    expect(storage.byWorkspace[0]?.id).toBe(workspaceB.id);
    expect(storage.byWorkspace[0]?.usedBytes).toBe(300);
    expect(storage.byWorkspace.find((row) => row.id === workspaceA.id)?.usedBytes).toBe(150);
    expect(storage.largest[0]?.filename).toBe("big.bin");
    expect(storage.largest.map((file) => file.filename)).not.toContain("pending.bin");
  });

  it("lists stale API tokens: never used or unused over the threshold, excluding revoked and recent", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser({ name: "Token Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });

    async function addToken(name: string, lastUsedAt: Date | null, revokedAt: Date | null = null) {
      await db.insert(apiTokens).values({
        workspaceId: workspace.id,
        name,
        tokenHash: crypto.randomUUID(),
        tokenPrefix: "agt_test",
        createdBy: owner.id,
        lastUsedAt,
        revokedAt,
      });
    }

    await addToken("never-used", null);
    await addToken("old", daysBefore(100));
    await addToken("recent", daysBefore(1));
    await addToken("revoked", null, AS_OF);

    const stale = await getStaleApiTokens(ctx, AS_OF);
    expect(stale.count).toBe(2);
    expect(stale.tokens.map((token) => token.name)).toEqual(["never-used", "old"]);
    expect(stale.tokens[0]?.workspaceName).toBe(workspace.name);
  });
});
