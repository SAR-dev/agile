import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/jobs/digest/route";
import { db } from "@/db/index";
import { notificationPrefs, userSettings, users } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { ticketWatchers } from "@/db/schema/tickets";
import { digestEmail, groupDigestItems } from "@/emails/digest";
import { env } from "@/lib/env";
import { notifyUser } from "@/lib/notifications/bus";
import { isDigestHour, sendDailyDigests } from "@/lib/notifications/digest";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

type SentJob = { name: string; data: Record<string, unknown> };
const state = vi.hoisted(() => ({ jobs: [] as SentJob[] }));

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
vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const AT = new Date("2026-12-08T08:00:00Z");

async function setup(digest: "off" | "daily" = "daily", locale: "en" | "ja" | null = null) {
  const recipient = await createUser({ name: "Digest User" });
  const actor = await createUser({ name: "Digest Actor" });
  const workspace = await createWorkspace({ ownerId: recipient.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, reporterId: recipient.id, title: "Digest ticket", number: 1 });
  await db.insert(userSettings).values({ userId: recipient.id, emailDigest: digest, locale });
  return { recipient, actor, workspace, project, ticket };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function addNotification(s: Setup, overrides: Partial<typeof notifications.$inferInsert> = {}) {
  const [row] = await db
    .insert(notifications)
    .values({
      userId: s.recipient.id,
      workspaceId: s.workspace.id,
      actorId: s.actor.id,
      type: "mentioned",
      ticketId: s.ticket.id,
      emailPending: true,
      createdAt: new Date("2026-12-07T10:00:00Z"),
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("notification fixture failed");
  return row;
}

beforeEach(async () => {
  state.jobs.length = 0;
  await resetTestDb();
});

describe("sendDailyDigests", () => {
  it("batches unread pending notifications into one job and claims them atomically", async () => {
    const s = await setup();
    await addNotification(s);
    await addNotification(s, { type: "assigned" });
    await addNotification(s, { readAt: new Date("2026-12-07T12:00:00Z") });
    await addNotification(s, { emailedAt: new Date("2026-12-07T09:00:00Z"), emailPending: false });

    expect(await sendDailyDigests(AT)).toEqual({ users: 1, sent: 1, notifications: 2 });
    expect(state.jobs).toHaveLength(1);
    expect(state.jobs[0]?.name).toBe("email.send");
    const data = state.jobs[0]?.data;
    expect(data?.to).toBe(s.recipient.email);
    expect(data?.subject).toBe("2 unread updates");
    expect(String(data?.text)).toContain(`/w/${s.workspace.slug}/notifications`);
    expect(String(data?.html)).toContain("Digest Actor");

    const claimed = await db
      .select({ emailedAt: notifications.emailedAt, emailPending: notifications.emailPending })
      .from(notifications)
      .where(eq(notifications.userId, s.recipient.id));
    expect(claimed.filter((row) => row.emailedAt?.getTime() === AT.getTime())).toHaveLength(2);
    expect(claimed.every((row) => row.emailPending === false)).toBe(true);

    expect(await sendDailyDigests(AT)).toEqual({ users: 1, sent: 0, notifications: 0 });
    expect(state.jobs).toHaveLength(1);
  });

  it("sends nothing for an opted-in user with no notifications, or for users who opted out", async () => {
    const s = await setup();
    expect(await sendDailyDigests(AT)).toEqual({ users: 1, sent: 0, notifications: 0 });
    expect(state.jobs).toHaveLength(0);

    await db.update(userSettings).set({ emailDigest: "off" }).where(eq(userSettings.userId, s.recipient.id));
    await addNotification(s);
    expect(await sendDailyDigests(AT)).toEqual({ users: 0, sent: 0, notifications: 0 });
    expect(state.jobs).toHaveLength(0);
  });

  it("drops disabled email types but keeps in-app-only users in the digest", async () => {
    const s = await setup();
    await db.insert(notificationPrefs).values([
      { userId: s.recipient.id, type: "mentioned", email: false, inApp: true },
      { userId: s.recipient.id, type: "assigned", email: true, inApp: false },
    ]);
    await addNotification(s, { type: "mentioned" });
    await addNotification(s, { type: "assigned" });

    expect(await sendDailyDigests(AT)).toEqual({ users: 1, sent: 1, notifications: 1 });
    const skipped = await db
      .select({ emailPending: notifications.emailPending, emailedAt: notifications.emailedAt })
      .from(notifications)
      .where(and(eq(notifications.userId, s.recipient.id), eq(notifications.type, "mentioned")));
    expect(skipped[0]?.emailPending).toBe(false);
    expect(skipped[0]?.emailedAt).toBeNull();
    expect(String(state.jobs[0]?.data.subject)).toContain("1 unread update");
  });

  it("skips deactivated users", async () => {
    const s = await setup();
    await addNotification(s);
    await db.update(users).set({ deactivatedAt: AT }).where(eq(users.id, s.recipient.id));
    expect(await sendDailyDigests(AT)).toEqual({ users: 0, sent: 0, notifications: 0 });
    expect(state.jobs).toHaveLength(0);
  });

  it("writes the digest in the recipient's language", async () => {
    const s = await setup("daily", "ja");
    await addNotification(s);

    expect(await sendDailyDigests(AT)).toMatchObject({ sent: 1, notifications: 1 });
    expect(state.jobs[0]?.data.subject).toBe("未読の更新 1件");
    expect(String(state.jobs[0]?.data.text)).toContain("さんが");
    expect(String(state.jobs[0]?.data.html)).toContain("さんが");
  });

  it("rolls up heavy watchers even when they never opted in, grouped by ticket (F8)", async () => {
    const s = await setup("off");
    // Watching the digest ticket plus nine more crosses the heavy threshold.
    await db.insert(ticketWatchers).values({ ticketId: s.ticket.id, userId: s.recipient.id });
    for (let index = 0; index < 9; index += 1) {
      const watched = await createTicket({ projectId: s.project.id, reporterId: s.actor.id, title: `Watched ${index}` });
      await db.insert(ticketWatchers).values({ ticketId: watched.id, userId: s.recipient.id });
    }
    await addNotification(s, { type: "commented" });
    await addNotification(s, { type: "commented" });
    await addNotification(s, { type: "assigned" });

    expect(await sendDailyDigests(AT)).toEqual({ users: 1, sent: 1, notifications: 3 });
    expect(state.jobs).toHaveLength(1);
    expect(String(state.jobs[0]?.data.text)).toContain("ENG-1 (3)");
    expect(String(state.jobs[0]?.data.html)).toContain("ENG-1 (3)");

    expect(await sendDailyDigests(AT)).toEqual({ users: 1, sent: 0, notifications: 0 });
  });

  it("batches watcher comments for heavy watchers instead of emailing immediately", async () => {
    const s = await setup("off");
    await db.insert(ticketWatchers).values({ ticketId: s.ticket.id, userId: s.recipient.id });
    for (let index = 0; index < 9; index += 1) {
      const watched = await createTicket({ projectId: s.project.id, reporterId: s.actor.id, title: `Watched ${index}` });
      await db.insert(ticketWatchers).values({ ticketId: watched.id, userId: s.recipient.id });
    }

    await notifyUser({
      userId: s.recipient.id,
      workspaceId: s.workspace.id,
      actorId: s.actor.id,
      type: "commented",
      ticketId: s.ticket.id,
    });
    expect(state.jobs).toHaveLength(0);
    const [row] = await db.select().from(notifications).where(eq(notifications.userId, s.recipient.id));
    expect(row).toMatchObject({ type: "commented", emailPending: true, emailedAt: null });

    // A non-heavy watcher still gets the immediate email.
    await db.delete(ticketWatchers).where(eq(ticketWatchers.userId, s.recipient.id));
    await notifyUser({
      userId: s.recipient.id,
      workspaceId: s.workspace.id,
      actorId: s.actor.id,
      type: "commented",
      ticketId: s.ticket.id,
    });
    expect(state.jobs).toHaveLength(1);
  });

  it("force mode sends regardless of the local hour (single daily cron)", async () => {
    const s = await setup();
    await db.update(userSettings).set({ timezone: "Asia/Tokyo" }).where(eq(userSettings.userId, s.recipient.id));
    await addNotification(s);

    // 09:00 in Tokyo: not the digest hour, force still sends (once-daily cron semantics).
    expect(await sendDailyDigests(new Date("2026-12-08T00:00:00Z"), { force: true })).toEqual({
      users: 1,
      sent: 1,
      notifications: 1,
    });
  });

  it("only sends at 08:00 in the user's timezone", async () => {
    const s = await setup();
    await db.update(userSettings).set({ timezone: "Asia/Tokyo" }).where(eq(userSettings.userId, s.recipient.id));
    await addNotification(s);

    // 09:00 in Tokyo: not due yet, the notification stays pending.
    expect(await sendDailyDigests(new Date("2026-12-08T00:00:00Z"))).toEqual({ users: 0, sent: 0, notifications: 0 });
    // 08:00 in Tokyo is 23:00 UTC the day before.
    expect(await sendDailyDigests(new Date("2026-12-07T23:00:00Z"))).toEqual({ users: 1, sent: 1, notifications: 1 });
  });
});

describe("groupDigestItems", () => {
  it("groups by ticket key in first-seen order", () => {
    const groups = groupDigestItems([
      { actorName: "A", type: "commented", target: "ENG-1", href: "/1", groupKey: "ENG-1" },
      { actorName: "B", type: "commented", target: "ENG-2", href: "/2", groupKey: "ENG-2" },
      { actorName: "C", type: "replied", target: "ENG-1", href: "/1", groupKey: "ENG-1" },
    ]);
    expect(groups.map((group) => [group.groupKey, group.items.length])).toEqual([
      ["ENG-1", 2],
      ["ENG-2", 1],
    ]);
  });

  it("renders group headers in text and nested lists in html", () => {
    const email = digestEmail({
      items: [
        { actorName: "A", type: "commented", target: "ENG-1", href: "/w/x/tickets/ENG-1", groupKey: "ENG-1" },
        { actorName: "B", type: "replied", target: "ENG-1", href: "/w/x/tickets/ENG-1", groupKey: "ENG-1" },
      ],
      total: 2,
      inboxHref: "/w/x/notifications",
      locale: "en",
    });
    expect(email.text).toContain("ENG-1 (2)");
    expect(email.html).toContain("<strong>ENG-1 (2)</strong>");
  });
});

describe("isDigestHour", () => {
  it("matches the 08:00 local hour across timezones and DST", () => {
    expect(isDigestHour("UTC", new Date("2026-12-08T08:00:00Z"))).toBe(true);
    expect(isDigestHour("UTC", new Date("2026-12-08T08:59:00Z"))).toBe(true);
    expect(isDigestHour("UTC", new Date("2026-12-08T07:59:00Z"))).toBe(false);
    expect(isDigestHour("Asia/Tokyo", new Date("2026-12-07T23:00:00Z"))).toBe(true);
    expect(isDigestHour("Asia/Kolkata", new Date("2026-12-08T02:45:00Z"))).toBe(true);
    expect(isDigestHour("America/New_York", new Date("2026-07-01T12:00:00Z"))).toBe(true);
    expect(isDigestHour("America/New_York", new Date("2026-01-01T12:00:00Z"))).toBe(false);
    expect(isDigestHour("America/New_York", new Date("2026-01-01T13:00:00Z"))).toBe(true);
  });

  it("falls back to UTC for invalid timezone names", () => {
    expect(isDigestHour("Mars/Olympus", new Date("2026-12-08T08:00:00Z"))).toBe(true);
    expect(isDigestHour("Mars/Olympus", new Date("2026-12-08T09:00:00Z"))).toBe(false);
  });
});

describe("POST /api/jobs/digest", () => {
  function request(token: string | null, body: object = { at: AT.toISOString() }) {
    return new Request("http://localhost:4000/api/jobs/digest", {
      method: "POST",
      headers: token ? { "content-type": "application/json", authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(body),
    });
  }

  it("rejects a missing or wrong secret", async () => {
    expect((await POST(request(null))).status).toBe(401);
    expect((await POST(request("wrong-secret"))).status).toBe(401);
    // AUTH_SECRET is the login-code HMAC key, never a job bearer token.
    expect((await POST(request(env.AUTH_SECRET))).status).toBe(401);
    expect(state.jobs).toHaveLength(0);
  });

  it("rejects invalid input without sending mail", async () => {
    const response = await POST(request(env.JOB_SECRET ?? "", { at: "yesterday" }));
    expect(response.status).toBe(400);
    expect(state.jobs).toHaveLength(0);
  });

  it("runs the digest with the shared secret", async () => {
    const s = await setup();
    await addNotification(s);
    const response = await POST(request(env.JOB_SECRET ?? ""));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ users: 1, sent: 1, notifications: 1 });
    expect(state.jobs).toHaveLength(1);
  });

  it("GET (cron) forces a run at any hour and requires the secret", async () => {
    const s = await setup();
    await db.update(userSettings).set({ timezone: "Asia/Tokyo" }).where(eq(userSettings.userId, s.recipient.id));
    await addNotification(s);
    const cronRequest = (token: string | null) =>
      new Request("http://localhost:4000/api/jobs/digest", {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
    expect((await GET(cronRequest(null))).status).toBe(401);
    const response = await GET(cronRequest(env.JOB_SECRET ?? ""));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ users: 1, sent: 1, notifications: 1 });
  });
});
