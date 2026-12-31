import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  acknowledgeDayPlanNoticeAction,
  addDayPlanItemAction,
  dayPlanNoticeAction,
  dayPlanRangeReportAction,
  dayPlanReportAction,
  endDayPlanSessionAction,
  listDayPlanAction,
  startDayPlanForSourceAction,
  startDayPlanSessionAction,
} from "@/app/actions/day-plan";
import { db } from "@/db/index";
import { workPlanItems } from "@/db/schema/day-plan";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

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
vi.mock("next-intl/server", () => ({ getLocale: async () => "en", getTranslations: async () => (key: string) => key }));

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.clear();
  state.jar.set(SESSION_COOKIE, token);
}

const DAY = "2026-12-22";

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const outsider = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, title: "Plan me" });
  return { owner, member, outsider, workspace, otherWorkspace, project, ticket };
}

const itemCount = async () => (await db.select().from(workPlanItems)).length;

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

describe("day plan actions", () => {
  it("refuses without a session", async () => {
    const s = await setup();
    const result = await addDayPlanItemAction({ workspaceId: s.workspace.id, day: DAY, sourceType: "ticket", sourceId: s.ticket.id });
    expect(result.ok).toBe(false);
    expect(await itemCount()).toBe(0);
  });

  it("refuses a workspace the caller is not a member of, without revealing it", async () => {
    const s = await setup();
    await signInAs(s.outsider.id);
    const result = await addDayPlanItemAction({ workspaceId: s.workspace.id, day: DAY, sourceType: "ticket", sourceId: s.ticket.id });
    expect(result.ok).toBe(false);
    expect(await itemCount()).toBe(0);
  });

  it("lets a member add an item (idempotently), start and end a timer, and list the day", async () => {
    const s = await setup();
    await signInAs(s.member.id);
    await acknowledgeDayPlanNoticeAction({});
    const first = await addDayPlanItemAction({ workspaceId: s.workspace.id, day: DAY, sourceType: "ticket", sourceId: s.ticket.id });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = await addDayPlanItemAction({ workspaceId: s.workspace.id, day: DAY, sourceType: "ticket", sourceId: s.ticket.id });
    expect(again.ok && again.data.id === first.data.id).toBe(true);

    const started = await startDayPlanSessionAction({ workspaceId: s.workspace.id, itemId: first.data.id });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const ended = await endDayPlanSessionAction({ workspaceId: s.workspace.id, sessionId: started.data.id });
    expect(ended.ok && ended.data.endedAt !== null).toBe(true);

    const day = await listDayPlanAction({ workspaceId: s.workspace.id, day: DAY, timeZone: "UTC" });
    expect(day.ok && day.data.items.length === 1).toBe(true);
  });

  it("day, report and range reads are always the caller's own, even when a userId is supplied", async () => {
    const s = await setup();
    const memberTicket = await createTicket({ projectId: s.project.id, title: "Member only" });

    await signInAs(s.owner.id);
    await acknowledgeDayPlanNoticeAction({});
    const ownerItem = await addDayPlanItemAction({ workspaceId: s.workspace.id, day: DAY, sourceType: "ticket", sourceId: s.ticket.id });
    if (!ownerItem.ok) throw new Error("owner add failed");

    await signInAs(s.member.id);
    await acknowledgeDayPlanNoticeAction({});
    const memberItem = await addDayPlanItemAction({
      workspaceId: s.workspace.id,
      day: DAY,
      sourceType: "ticket",
      sourceId: memberTicket.id,
    });
    if (!memberItem.ok) throw new Error("member add failed");
    const memberSession = await startDayPlanSessionAction({ workspaceId: s.workspace.id, itemId: memberItem.data.id });
    if (!memberSession.ok) throw new Error("member start failed");

    // The owner asks (with a stray userId) for the member's day: they get their own.
    await signInAs(s.owner.id);
    const withUserId = (input: object) => ({ ...input, userId: s.member.id }) as never;
    const day = await listDayPlanAction(withUserId({ workspaceId: s.workspace.id, day: DAY, timeZone: "UTC" }));
    expect(day.ok && day.data.items.map((item) => item.id)).toEqual([ownerItem.data.id]);
    const report = await dayPlanReportAction(withUserId({ workspaceId: s.workspace.id, day: DAY, timeZone: "UTC" }));
    expect(report.ok && report.data.items.map((item) => item.id)).toEqual([ownerItem.data.id]);
    const range = await dayPlanRangeReportAction(withUserId({ workspaceId: s.workspace.id, from: DAY, to: DAY, timeZone: "UTC" }));
    expect(range.ok && range.data.days).toEqual([]);
    expect(range.ok && range.data.userId).toBe(s.owner.id);
  });

  it("refuses to add or start until the visibility notice is confirmed", async () => {
    const s = await setup();
    await signInAs(s.member.id);
    const input = { workspaceId: s.workspace.id, day: DAY, sourceType: "ticket" as const, sourceId: s.ticket.id };
    expect((await addDayPlanItemAction(input)).ok).toBe(false);
    expect((await startDayPlanForSourceAction(input)).ok).toBe(false);
    expect(await itemCount()).toBe(0);
    await acknowledgeDayPlanNoticeAction({});
    expect((await addDayPlanItemAction(input)).ok).toBe(true);
  });

  it("rejects invalid input", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    const result = await addDayPlanItemAction({
      workspaceId: s.workspace.id,
      day: "nonsense",
      sourceType: "ticket",
      sourceId: "not-a-uuid",
    });
    expect(result.ok).toBe(false);
    expect(await itemCount()).toBe(0);
  });

  it("does not let one person end another person's timer", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    await acknowledgeDayPlanNoticeAction({});
    const added = await addDayPlanItemAction({ workspaceId: s.workspace.id, day: DAY, sourceType: "ticket", sourceId: s.ticket.id });
    if (!added.ok) throw new Error("add failed");
    const started = await startDayPlanSessionAction({ workspaceId: s.workspace.id, itemId: added.data.id });
    if (!started.ok) throw new Error("start failed");

    await signInAs(s.member.id);
    const result = await endDayPlanSessionAction({ workspaceId: s.workspace.id, sessionId: started.data.id });
    expect(result.ok).toBe(false);
    const [row] = await db.select().from(workPlanItems).where(eq(workPlanItems.id, added.data.id));
    expect(row).toBeDefined();
  });
});

describe("first-use notice", () => {
  it("is unseen by default and stays acknowledged once confirmed", async () => {
    const s = await setup();
    await signInAs(s.member.id);
    const before = await dayPlanNoticeAction({});
    expect(before.ok && before.data.seen).toBe(false);
    const ack = await acknowledgeDayPlanNoticeAction({});
    expect(ack.ok).toBe(true);
    const after = await dayPlanNoticeAction({});
    expect(after.ok && after.data.seen).toBe(true);
    // A second confirmation is harmless.
    expect((await acknowledgeDayPlanNoticeAction({})).ok).toBe(true);
    // Someone else's flag is separate.
    await signInAs(s.owner.id);
    const owner = await dayPlanNoticeAction({});
    expect(owner.ok && owner.data.seen).toBe(false);
  });

  it("refuses without a session", async () => {
    expect((await dayPlanNoticeAction({})).ok).toBe(false);
    expect((await acknowledgeDayPlanNoticeAction({})).ok).toBe(false);
  });
});
