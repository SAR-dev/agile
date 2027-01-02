import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMeeting, listMeetingsInRange } from "@/lib/meetings/service";
import { checkAvailability, loadPeopleDay } from "@/lib/people/availability";
import { addLeave, leaveDays, listLeave, removeLeave } from "@/lib/people/leave";
import { addLeaveSchema } from "@/lib/people/schemas";
import type { Ctx } from "@/lib/permissions/can";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const DAY = "2027-03-10";

async function setup() {
  const [owner, ann, bob, outsider] = await Promise.all([createUser(), createUser(), createUser(), createUser()]);
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: ann.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: bob.id, role: "member" });
  const ctx = (userId: string, role?: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map(role ? [[workspace.id, role]] : []),
    systemRole: "user",
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  await createSpace(ctx(owner.id, "owner"), workspace.id, { key: "DOCS", name: "Docs" });
  return { workspace, ann, bob, outsider, annCtx: ctx(ann.id, "member"), bobCtx: ctx(bob.id, "member"), outsiderCtx: ctx(outsider.id) };
}

type S = Awaited<ReturnType<typeof setup>>;

const meet = (s: S, attendeeIds: string[], extra: { startsAt?: string; meetingDate?: string; durationMinutes?: number } = {}) =>
  createMeeting(s.annCtx, s.workspace.id, { spaceKey: "DOCS", title: "Sync", attendeeIds, ...extra });

const slot = (userIds: string[], time: string | null) => ({
  userIds,
  date: DAY,
  startsAt: time ? `${DAY}T${time}:00.000Z` : null,
  durationMinutes: 30,
});

beforeEach(async () => {
  await resetTestDb();
});

describe("leave", () => {
  it("is visible to colleagues and removable only by its owner", async () => {
    const s = await setup();
    await addLeave(s.annCtx, s.workspace.id, { startsOn: "2027-03-09", endsOn: "2027-03-11" });
    const [entry] = await listLeave(s.bobCtx, s.workspace.id, { userIds: [s.ann.id], from: DAY, to: DAY });
    expect(entry).toMatchObject({ startsOn: "2027-03-09", endsOn: "2027-03-11" });
    expect(leaveDays([entry as NonNullable<typeof entry>], DAY, "2027-03-13")).toEqual([DAY, "2027-03-11"]);
    await expect(removeLeave(s.bobCtx, s.workspace.id, entry?.id ?? "")).rejects.toMatchObject({ code: "not_found" });
    await removeLeave(s.annCtx, s.workspace.id, entry?.id ?? "");
    expect(await listLeave(s.annCtx, s.workspace.id, { userIds: [s.ann.id], from: DAY })).toEqual([]);
  });

  it("is closed to outsiders and refuses a reversed range", async () => {
    const s = await setup();
    await expect(listLeave(s.outsiderCtx, s.workspace.id, { userIds: [s.ann.id], from: DAY })).rejects.toMatchObject({ code: "not_found" });
    await expect(addLeave(s.outsiderCtx, s.workspace.id, { startsOn: DAY, endsOn: DAY })).rejects.toMatchObject({ code: "not_found" });
    expect(addLeaveSchema.safeParse({ workspaceId: s.workspace.id, startsOn: DAY, endsOn: "2027-03-09" }).success).toBe(false);
  });
});

describe("availability", () => {
  it("marks who is in an overlapping meeting or on leave, not a back-to-back one", async () => {
    const s = await setup();
    await meet(s, [s.ann.id], { startsAt: `${DAY}T10:00:00.000Z`, durationMinutes: 60 });
    await addLeave(s.bobCtx, s.workspace.id, { startsOn: DAY, endsOn: DAY });
    const ids = [s.ann.id, s.bob.id, s.outsider.id];
    expect(await checkAvailability(s.annCtx, s.workspace.id, slot(ids, "10:30"), "UTC")).toEqual({
      [s.ann.id]: "busy",
      [s.bob.id]: "leave",
    });
    expect(await checkAvailability(s.annCtx, s.workspace.id, slot([s.ann.id], "11:00"), "UTC")).toEqual({});
    expect(await checkAvailability(s.annCtx, s.workspace.id, slot([s.ann.id], null), "UTC")).toEqual({ [s.ann.id]: "busy" });
  });

  it("ignores the meeting being edited", async () => {
    const s = await setup();
    const meeting = await meet(s, [s.ann.id], { meetingDate: DAY });
    const query = slot([s.ann.id], "09:00");
    expect(await checkAvailability(s.annCtx, s.workspace.id, query, "UTC")).toEqual({ [s.ann.id]: "busy" });
    expect(await checkAvailability(s.annCtx, s.workspace.id, { ...query, excludeMeetingId: meeting.id }, "UTC")).toEqual({});
  });

  it("shows each person's own day, in the viewer's zone", async () => {
    const s = await setup();
    await meet(s, [s.ann.id], { startsAt: `${DAY}T01:00:00.000Z`, durationMinutes: 60 });
    await meet(s, [s.bob.id], { meetingDate: DAY });
    await addLeave(s.bobCtx, s.workspace.id, { startsOn: DAY, endsOn: DAY });
    const columns = await loadPeopleDay(s.annCtx, s.workspace.id, [s.ann.id, s.bob.id, s.outsider.id], DAY, "Asia/Tokyo");
    expect(columns).toHaveLength(2);
    const ann = columns.find((column) => column.id === s.ann.id);
    expect(ann).toMatchObject({ onLeave: false, allDay: [], blocks: [{ startMinute: 600, endMinute: 660 }] });
    const bob = columns.find((column) => column.id === s.bob.id);
    expect(bob).toMatchObject({ onLeave: true, blocks: [] });
    expect(bob?.allDay).toHaveLength(1);
  });

  it("filters the calendar to one member's meetings", async () => {
    const s = await setup();
    await meet(s, [s.ann.id], { meetingDate: DAY });
    const mine = await meet(s, [s.bob.id], { meetingDate: DAY });
    const rows = await listMeetingsInRange(s.annCtx, s.workspace.id, DAY, DAY, { memberId: s.bob.id });
    expect(rows.map((row) => row.id)).toEqual([mine.id]);
  });
});
