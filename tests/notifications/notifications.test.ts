import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  archiveNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  snoozeNotificationAction,
} from "@/app/actions/notifications";
import { updateDigestAction, updateNotificationPreferenceAction } from "@/app/actions/preferences";
import { db } from "@/db/index";
import { notificationPrefs, userSettings } from "@/db/schema/identity";
import { mentions, notifications } from "@/db/schema/notifications";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { NotFoundError } from "@/lib/errors";
import { notifyUser, queueNotificationEmails } from "@/lib/notifications/bus";
import { sendDailyDigests } from "@/lib/notifications/digest";
import { ensureNotificationListener, publishNotification, subscribeNotifications } from "@/lib/notifications/realtime";
import * as service from "@/lib/notifications/service";
import { computeSnoozeUntil } from "@/lib/notifications/snooze";
import type { Ctx } from "@/lib/permissions/can";
import * as preferences from "@/lib/preferences/service";
import { formatTicketKey } from "@/lib/utils";
import { createComment } from "../factories/comments";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

type SentEmail = { to: string; subject: string; href: string };
const state = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  jobs: [] as Array<{ name: string; data: Record<string, unknown> }>,
  emails: [] as SentEmail[],
}));

vi.mock("pg-boss", () => ({
  default: class FakeBoss {
    async start() {
      return this;
    }
    async send(name: string, data: object) {
      state.jobs.push({ name, data: data as Record<string, unknown> });
      return `job-${state.jobs.length}`;
    }
  },
}));
vi.mock("@/lib/email", () => ({
  sendNotificationEmail: async (to: string | { email: string }, input: { subject: string; href: string }) => {
    state.emails.push({ to: typeof to === "string" ? to : to.email, subject: input.subject, href: input.href });
  },
}));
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

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const actor = await createUser({ name: "Actor" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, reporterId: owner.id, title: "Mentioned ticket", number: 1 });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "EXT" });
  const otherTicket = await createTicket({ projectId: otherProject.id, reporterId: outsider.id, title: "Foreign ticket", number: 1 });
  return { owner, member, outsider, actor, workspace, otherWorkspace, project, ticket, otherTicket };
}

const ctxFor = (user: { id: string }, ws: string): Ctx => ({
  userId: user.id,
  memberships: new Map([[ws, "member" as const]]),
  projectRoles: new Map(),
  restrictedProjects: new Set(),
});
type Setup = Awaited<ReturnType<typeof setup>>;
async function login(user: { id: string }) {
  state.jar.set(SESSION_COOKIE, (await createSession(user.id)).token);
}

type NoticeType = "assigned" | "mentioned" | "replied" | "commented" | "status_changed" | "page_commented";
type InsertInput = {
  userId: string;
  workspaceId: string;
  actorId: string;
  type: NoticeType;
  ticketId?: string;
  readAt?: Date | null;
  payload?: Record<string, unknown>;
};
async function insert(input: InsertInput) {
  const [row] = await db
    .insert(notifications)
    .values({
      userId: input.userId,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      type: input.type,
      ticketId: input.ticketId ?? null,
      readAt: input.readAt ?? null,
      payload: input.payload ?? null,
      createdAt: new Date(),
    })
    .returning();
  if (!row) throw new Error("notification fixture failed");
  return row;
}
function add(s: Setup, userId: string, type: InsertInput["type"], extra: Partial<InsertInput> = {}) {
  return insert({ userId, workspaceId: s.workspace.id, actorId: s.actor.id, ticketId: s.ticket.id, type, ...extra });
}
async function unread(userId: string, workspaceId: string): Promise<number> {
  const scoped = and(eq(notifications.userId, userId), eq(notifications.workspaceId, workspaceId), isNull(notifications.readAt));
  const rows = await db.select({ count: sql<number>`count(*)::int` }).from(notifications).where(scoped);
  return rows[0]?.count ?? 0;
}

beforeEach(async () => {
  state.jar.clear();
  state.jobs.length = 0;
  state.emails.length = 0;
  await resetTestDb();
});

describe("notification actions: five cases", () => {
  it("rejects an unauthenticated caller without changing the notification", async () => {
    const s = await setup();
    const n = await add(s, s.member.id, "mentioned");
    expect(await markNotificationReadAction({ workspaceId: s.workspace.id, id: n.id })).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await unread(s.member.id, s.workspace.id)).toBe(1);
  });

  it("returns not found for another workspace and changes nothing", async () => {
    const s = await setup();
    const n = await add(s, s.member.id, "mentioned");
    await login(s.outsider);
    expect(await markNotificationReadAction({ workspaceId: s.workspace.id, id: n.id })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await unread(s.member.id, s.workspace.id)).toBe(1);
  });

  it("lets a member mark their own notification read", async () => {
    const s = await setup();
    const n = await add(s, s.member.id, "replied");
    await login(s.member);
    expect(await markNotificationReadAction({ workspaceId: s.workspace.id, id: n.id })).toMatchObject({
      ok: true,
      data: { id: n.id, read: true },
    });
    expect(await unread(s.member.id, s.workspace.id)).toBe(0);
  });

  it("lets an owner mark all of their notifications read", async () => {
    const s = await setup();
    await add(s, s.owner.id, "assigned");
    await add(s, s.owner.id, "status_changed");
    await login(s.owner);
    expect(await markAllNotificationsReadAction({ workspaceId: s.workspace.id })).toMatchObject({ ok: true, data: { count: 2 } });
    expect(await service.unreadCount(ctxFor(s.owner, s.workspace.id), s.workspace.id)).toBe(0);
  });

  it("rejects invalid input without writing", async () => {
    const s = await setup();
    const n = await add(s, s.member.id, "mentioned");
    await login(s.member);
    expect(await markNotificationReadAction({ workspaceId: s.workspace.id, id: "bad-id" })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
    expect((await updateDigestAction({ digest: "weekly" })).ok).toBe(false);
    expect(await unread(s.member.id, s.workspace.id)).toBe(1);
    expect(n.readAt).toBeNull();
  });
});

describe("notification service", () => {
  it("returns serializable views joined to actor, ticket and workspace", async () => {
    const s = await setup();
    const n = await add(s, s.member.id, "mentioned", { payload: { excerpt: "hello @Member" } });
    const [view] = await service.listForWorkspace(ctxFor(s.member, s.workspace.id), s.workspace.id);
    const key = formatTicketKey(s.project.key, s.ticket.number);
    expect(view).toMatchObject({
      id: n.id,
      actor: { id: s.actor.id, name: "Actor" },
      type: "mentioned",
      kind: "mention",
      ticketKey: key,
      ticketTitle: s.ticket.title,
      excerpt: "hello @Member",
      read: false,
    });
    expect(view?.targetHref).toContain(`/tickets/${key}`);
    expect(typeof view?.createdAt).toBe("string");
    expect(await service.listRecent(ctxFor(s.member, s.workspace.id), s.workspace.id, 2)).toHaveLength(1);
  });

  it("counts unread, marks read and stays idempotent", async () => {
    const s = await setup();
    const first = await add(s, s.member.id, "assigned");
    await add(s, s.member.id, "replied");
    await add(s, s.member.id, "commented", { readAt: new Date() });
    expect(await service.unreadCount(ctxFor(s.member, s.workspace.id), s.workspace.id)).toBe(2);
    expect((await service.markRead(ctxFor(s.member, s.workspace.id), s.workspace.id, first.id)).read).toBe(true);
    expect((await service.markRead(ctxFor(s.member, s.workspace.id), s.workspace.id, first.id)).read).toBe(true);
    expect(await service.unreadCount(ctxFor(s.member, s.workspace.id), s.workspace.id)).toBe(1);
    await expect(service.markRead(ctxFor(s.member, s.workspace.id), s.workspace.id, randomUUID())).rejects.toThrow(NotFoundError);
  });

  it("filters all, unread and mentions tabs", async () => {
    const s = await setup();
    await add(s, s.member.id, "mentioned");
    await add(s, s.member.id, "assigned", { readAt: new Date() });
    await add(s, s.member.id, "status_changed");
    expect(await service.listForWorkspace(ctxFor(s.member, s.workspace.id), s.workspace.id)).toHaveLength(3);
    expect(await service.listForWorkspace(ctxFor(s.member, s.workspace.id), s.workspace.id, "unread")).toHaveLength(2);
    const mentions = await service.listForWorkspace(ctxFor(s.member, s.workspace.id), s.workspace.id, "mentions");
    expect(mentions).toHaveLength(1);
    expect(mentions[0]?.kind).toBe("mention");
    expect(await service.listRecent(ctxFor(s.member, s.workspace.id), s.workspace.id, 2)).toHaveLength(2);
  });

  it("isolates users and workspaces", async () => {
    const s = await setup();
    await add(s, s.member.id, "mentioned");
    await add(s, s.owner.id, "replied");
    const foreign = await insert({
      userId: s.outsider.id,
      workspaceId: s.otherWorkspace.id,
      actorId: s.actor.id,
      type: "assigned",
      ticketId: s.otherTicket.id,
    });
    const mine = await service.listForWorkspace(ctxFor(s.member, s.workspace.id), s.workspace.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]?.actor.name).toBe("Actor");
    await expect(service.listForWorkspace(ctxFor(s.member, s.workspace.id), s.otherWorkspace.id)).rejects.toThrow(NotFoundError);
    await expect(service.unreadCount(ctxFor(s.outsider, s.otherWorkspace.id), s.workspace.id)).rejects.toThrow(NotFoundError);
    await expect(service.markRead(ctxFor(s.member, s.workspace.id), s.workspace.id, foreign.id)).rejects.toThrow(NotFoundError);
    expect(await service.unreadCount(ctxFor(s.outsider, s.otherWorkspace.id), s.otherWorkspace.id)).toBe(1);
  });
});

describe("notification bus and preferences", () => {
  it("creates a mention notification and queues one email", async () => {
    const s = await setup();
    const comment = await createComment({ ticketId: s.ticket.id, authorId: s.actor.id, body: "@Member please review" });
    const commentId = comment.id;
    await db.insert(mentions).values({ sourceType: "comment", sourceId: commentId, userId: s.member.id });
    await notifyUser({
      userId: s.member.id,
      workspaceId: s.workspace.id,
      actorId: s.actor.id,
      type: "mentioned",
      ticketId: s.ticket.id,
      commentId,
      payload: { excerpt: "@Member please review" },
    });
    const rows = await db.select().from(notifications);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "mentioned", emailPending: true, actorId: s.actor.id, ticketId: s.ticket.id });
    expect(state.jobs).toHaveLength(1);
    expect(state.jobs[0]).toMatchObject({ name: "email.send" });
    expect(state.jobs[0]?.data.to).toBe(s.member.email);
    expect((await service.listForWorkspace(ctxFor(s.member, s.workspace.id), s.workspace.id, "mentions"))[0]?.excerpt).toBe(
      "@Member please review",
    );
  });

  it("does not queue an email when the type's email preference is off", async () => {
    const s = await setup();
    await db.insert(notificationPrefs).values({ userId: s.member.id, type: "mentioned", email: false, inApp: true });
    await notifyUser({ userId: s.member.id, workspaceId: s.workspace.id, actorId: s.actor.id, type: "mentioned", ticketId: s.ticket.id });
    expect((await db.select().from(notifications))[0]?.emailPending).toBe(false);
    expect(state.jobs).toHaveLength(0);
    expect(state.emails).toHaveLength(0);
  });

  it("loads defaults, updates preferences and respects a daily digest", async () => {
    const s = await setup();
    expect(await preferences.listPreferences(ctxFor(s.member, s.workspace.id))).toMatchObject({
      timezone: "UTC",
      emailDigest: "off",
      types: { mentioned: { inApp: true, email: true } },
    });
    await login(s.member);
    expect((await updateNotificationPreferenceAction({ type: "mentioned", channel: "email", enabled: false })).ok).toBe(true);
    expect((await updateDigestAction({ digest: "daily" })).ok).toBe(true);
    expect(await preferences.listPreferences(ctxFor(s.member, s.workspace.id))).toMatchObject({
      emailDigest: "daily",
      types: { mentioned: { inApp: true, email: false } },
    });
    expect((await db.select().from(userSettings))[0]?.emailDigest).toBe("daily");
    await notifyUser({ userId: s.member.id, workspaceId: s.workspace.id, actorId: s.actor.id, type: "assigned", ticketId: s.ticket.id });
    expect(state.jobs).toHaveLength(0);
    expect((await db.select().from(notifications))[0]?.emailPending).toBe(true);
    // The catch-up pass leaves digest users alone; the scheduled job batches them.
    expect(await queueNotificationEmails()).toBe(0);
    expect(state.emails).toHaveLength(0);
    expect(await sendDailyDigests(new Date("2026-12-08T08:00:00Z"))).toMatchObject({ sent: 1, notifications: 1 });
    expect(state.jobs).toHaveLength(1);
    expect(state.jobs[0]?.data.subject).toContain("1 unread update");
    expect((await db.select().from(notifications))[0]?.emailedAt).not.toBeNull();
  });
});

describe("priority inbox, snooze and archive (B2)", () => {
  const inOneHour = () => new Date(Date.now() + 3_600_000).toISOString();

  it("orders mentions and assignments before watcher activity, unread first", async () => {
    const s = await setup();
    const ctx = ctxFor(s.member, s.workspace.id);
    const watcherOld = await insert({ userId: s.member.id, workspaceId: s.workspace.id, actorId: s.actor.id, type: "commented" });
    const assigned = await insert({ userId: s.member.id, workspaceId: s.workspace.id, actorId: s.actor.id, type: "assigned" });
    const mentionedRead = await insert({
      userId: s.member.id,
      workspaceId: s.workspace.id,
      actorId: s.actor.id,
      type: "mentioned",
      readAt: new Date(),
    });
    void watcherOld;
    const views = await service.listForWorkspace(ctx, s.workspace.id, "all");
    expect(views.map((view) => view.id)).toEqual([assigned.id, mentionedRead.id, watcherOld.id]);
    expect(views[0]).toMatchObject({ priority: "high", snoozedUntil: null, archived: false });
    expect(views[2]?.priority).toBe("normal");
  });

  it("snoozes out of the inbox and back, and rejects past or distant instants", async () => {
    const s = await setup();
    const ctx = ctxFor(s.member, s.workspace.id);
    const row = await insert({ userId: s.member.id, workspaceId: s.workspace.id, actorId: s.actor.id, type: "mentioned" });

    const snoozed = await service.snoozeNotification(ctx, s.workspace.id, row.id, inOneHour());
    expect(snoozed.snoozedUntil).not.toBeNull();
    expect(await service.listForWorkspace(ctx, s.workspace.id, "all")).toEqual([]);
    expect(await service.unreadCount(ctx, s.workspace.id)).toBe(0);
    expect((await service.listForWorkspace(ctx, s.workspace.id, "snoozed")).map((view) => view.id)).toEqual([row.id]);

    const woken = await service.snoozeNotification(ctx, s.workspace.id, row.id, null);
    expect(woken.snoozedUntil).toBeNull();
    expect((await service.listForWorkspace(ctx, s.workspace.id, "all")).map((view) => view.id)).toEqual([row.id]);

    await expect(service.snoozeNotification(ctx, s.workspace.id, row.id, new Date(Date.now() - 1000).toISOString())).rejects.toThrow(
      /future/i,
    );
    await expect(
      service.snoozeNotification(ctx, s.workspace.id, row.id, new Date(Date.now() + 31 * 86_400_000).toISOString()),
    ).rejects.toThrow(/future/i);
    // Another user's notification is not found, never snoozed.
    const outsiderCtx = ctxFor(s.outsider, s.workspace.id);
    await expect(service.snoozeNotification(outsiderCtx, s.workspace.id, row.id, inOneHour())).rejects.toThrow(/not found/i);
  });

  it("archives out of every inbox tab except Archived, and unarchives", async () => {
    const s = await setup();
    const ctx = ctxFor(s.member, s.workspace.id);
    const row = await insert({ userId: s.member.id, workspaceId: s.workspace.id, actorId: s.actor.id, type: "assigned" });
    await service.snoozeNotification(ctx, s.workspace.id, row.id, inOneHour());

    const archived = await service.archiveNotification(ctx, s.workspace.id, row.id, true);
    expect(archived).toMatchObject({ archived: true, snoozedUntil: null });
    expect(await service.listForWorkspace(ctx, s.workspace.id, "all")).toEqual([]);
    expect(await service.listForWorkspace(ctx, s.workspace.id, "snoozed")).toEqual([]);
    expect((await service.listForWorkspace(ctx, s.workspace.id, "archived")).map((view) => view.id)).toEqual([row.id]);
    expect(await service.unreadCount(ctx, s.workspace.id)).toBe(0);

    const restored = await service.archiveNotification(ctx, s.workspace.id, row.id, false);
    expect(restored.archived).toBe(false);
    expect((await service.listForWorkspace(ctx, s.workspace.id, "all")).map((view) => view.id)).toEqual([row.id]);
  });

  it("wires snooze/archive through actions with workspace scoping", async () => {
    const s = await setup();
    const row = await insert({ userId: s.member.id, workspaceId: s.workspace.id, actorId: s.actor.id, type: "assigned" });
    await login(s.member);
    expect((await snoozeNotificationAction({ workspaceId: s.workspace.id, id: row.id, until: inOneHour() })).ok).toBe(true);
    expect((await archiveNotificationAction({ workspaceId: s.workspace.id, id: row.id, archived: true })).ok).toBe(true);
    // Foreign workspace id: not found, nothing changes.
    const denied = await snoozeNotificationAction({ workspaceId: s.otherWorkspace.id, id: row.id, until: inOneHour() });
    expect(denied.ok ? null : denied.error.code).toBe("not_found");
    // Malformed instant: validation error.
    const invalid = await snoozeNotificationAction({ workspaceId: s.workspace.id, id: row.id, until: "next week" });
    expect(invalid.ok ? null : invalid.error.code).toBe("validation");
  });

  it("publishes realtime events only to the recipient's subscribers", async () => {
    const s = await setup();
    await ensureNotificationListener();
    const seen: string[] = [];
    const unsubscribe = subscribeNotifications(s.member.id, (event) => seen.push(event.id));
    await publishNotification(s.member.id, {
      id: "n1",
      workspaceId: s.workspace.id,
      type: "mentioned",
      createdAt: new Date().toISOString(),
    });
    await publishNotification(s.owner.id, {
      id: "n2",
      workspaceId: s.workspace.id,
      type: "mentioned",
      createdAt: new Date().toISOString(),
    });
    await vi.waitFor(() => expect(seen).toEqual(["n1"]));
    unsubscribe();
    await publishNotification(s.member.id, {
      id: "n3",
      workspaceId: s.workspace.id,
      type: "mentioned",
      createdAt: new Date().toISOString(),
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(seen).toEqual(["n1"]);
  });

  it("notifyUser fans out to live subscribers", async () => {
    const s = await setup();
    await ensureNotificationListener();
    const seen: string[] = [];
    const unsubscribe = subscribeNotifications(s.member.id, (event) => seen.push(event.id));
    await notifyUser({ userId: s.member.id, workspaceId: s.workspace.id, actorId: s.actor.id, type: "assigned", ticketId: s.ticket.id });
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    unsubscribe();
    expect(seen[0]).toBeTruthy();
  });

  it("computes snooze presets in local time", () => {
    const from = new Date(2026, 11, 11, 10, 0, 0);
    expect(computeSnoozeUntil({ preset: "later-today" }, from)?.getHours()).toBe(17);
    const evening = new Date(2026, 11, 11, 18, 0, 0);
    const rolled = computeSnoozeUntil({ preset: "later-today" }, evening);
    expect(rolled?.getDate()).toBe(12);
    expect(rolled?.getHours()).toBe(9);
    expect(computeSnoozeUntil({ preset: "tomorrow" }, from)?.getDate()).toBe(12);
    expect(computeSnoozeUntil({ preset: "next-week" }, from)?.getDate()).toBe(18);
    expect(computeSnoozeUntil({ preset: "custom", until: "not-a-date" }, from)).toBeNull();
  });
});
