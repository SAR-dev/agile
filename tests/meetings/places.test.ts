import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildFeedEvents } from "@/lib/feeds/service";
import { archiveMeeting, createMeeting, listMeetings, listMeetingsInRange, restoreMeeting, updateMeeting } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { findFreePlaces, loadPlaceDay } from "@/lib/places/availability";
import { createPlace, listPlaces, setPlaceArchived, updatePlace } from "@/lib/places/service";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb, testDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const DAY = "2027-03-10";
const at = (time: string) => `${DAY}T${time}:00.000Z`;

async function setup() {
  const [owner, creator, other, outsider] = await Promise.all([createUser(), createUser(), createUser(), createUser()]);
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: creator.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: other.id, role: "member" });
  const ctx = (userId: string, role?: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map(role ? [[workspace.id, role]] : []),
    systemRole: "user",
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  const ownerCtx = ctx(owner.id, "owner");
  await createSpace(ownerCtx, workspace.id, { key: "DOCS", name: "Docs" });
  const room = await createPlace(ownerCtx, { workspaceId: workspace.id, name: "Room A", capacity: 8, note: null });
  return {
    workspace,
    room,
    ownerCtx,
    creatorCtx: ctx(creator.id, "member"),
    otherCtx: ctx(other.id, "member"),
    outsiderCtx: ctx(outsider.id),
    creator,
  };
}

type S = Awaited<ReturnType<typeof setup>>;

function book(s: S, extra: { startsAt?: string; durationMinutes?: number; meetingDate?: string; placeId?: string } = {}, zone = "UTC") {
  const base = extra.meetingDate ? {} : { startsAt: at("10:00"), durationMinutes: 60 };
  return createMeeting(
    s.creatorCtx,
    s.workspace.id,
    { spaceKey: "DOCS", title: "Planning", attendeeIds: [s.creator.id], placeId: s.room.id, ...base, ...extra },
    "en",
    { timeZone: zone },
  );
}

const pageCount = async () => Number((await testDb.execute(sql`select count(*) as n from pages where archived_at is null`)).rows[0]?.n);
const taken = { key: "meetings.placeTaken" };
const forbidden = { key: "meetings.bookingForbidden" };

beforeEach(async () => {
  await resetTestDb();
});

describe("managing places", () => {
  it("is for owners only, and hidden from outsiders", async () => {
    const s = await setup();
    const input = { workspaceId: s.workspace.id, name: "Room B", capacity: null, note: null };
    await expect(createPlace(s.creatorCtx, input)).rejects.toMatchObject({ code: "forbidden" });
    await expect(updatePlace(s.creatorCtx, { ...input, placeId: s.room.id })).rejects.toMatchObject({ code: "forbidden" });
    await expect(setPlaceArchived(s.creatorCtx, { ...input, placeId: s.room.id, archived: true })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(createPlace(s.outsiderCtx, input)).rejects.toMatchObject({ code: "not_found" });
    await expect(listPlaces(s.outsiderCtx, s.workspace.id)).rejects.toMatchObject({ code: "not_found" });
    expect(await listPlaces(s.creatorCtx, s.workspace.id)).toHaveLength(1);
  });

  it("refuses a second live place with the same name, and frees the name on archive", async () => {
    const s = await setup();
    const input = { workspaceId: s.workspace.id, name: "room a", capacity: null, note: null };
    await expect(createPlace(s.ownerCtx, input)).rejects.toMatchObject({ key: "places.nameTaken" });
    await setPlaceArchived(s.ownerCtx, { workspaceId: s.workspace.id, placeId: s.room.id, archived: true });
    await expect(createPlace(s.ownerCtx, input)).resolves.toMatchObject({ name: "room a" });
    await expect(setPlaceArchived(s.ownerCtx, { workspaceId: s.workspace.id, placeId: s.room.id, archived: false })).rejects.toMatchObject({
      key: "places.nameTaken",
    });
  });
});

describe("booking a place", () => {
  it("refuses an overlap without leaving an agenda page, and allows back-to-back", async () => {
    const s = await setup();
    const first = await book(s);
    expect(first.place).toMatchObject({ name: "Room A" });
    const pages = await pageCount();
    await expect(book(s, { startsAt: at("10:30"), durationMinutes: 30 })).rejects.toMatchObject(taken);
    expect(await pageCount()).toBe(pages);
    await expect(book(s, { startsAt: at("11:00"), durationMinutes: 30 })).resolves.toBeDefined();
  });

  it("lets only one of two simultaneous bookings succeed", async () => {
    const s = await setup();
    const results = await Promise.allSettled([book(s), book(s)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: taken });
  });

  it("is enforced by the database for raw writes too", async () => {
    const s = await setup();
    await book(s);
    const second = await book(s, { startsAt: at("12:00"), durationMinutes: 30 });
    await expect(
      testDb.execute(sql`update meetings set starts_at = ${at("10:15")}::timestamptz where id = ${second.id}`),
    ).rejects.toMatchObject({ cause: { code: "23P01" } });
  });

  it("refuses another workspace's place", async () => {
    const s = await setup();
    const foreignOwner = await createUser();
    const foreign = await createWorkspace({ ownerId: foreignOwner.id });
    const foreignCtx: Ctx = {
      userId: foreignOwner.id,
      memberships: new Map([[foreign.id, "owner"]]),
      systemRole: "user",
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    const theirs = await createPlace(foreignCtx, { workspaceId: foreign.id, name: "Theirs", capacity: null, note: null });
    await expect(book(s, { placeId: theirs.id })).rejects.toMatchObject({ key: "places.notFound" });
  });

  it("gives a timed booking 30 minutes by default", async () => {
    const s = await setup();
    await expect(book(s, { durationMinutes: undefined })).resolves.toMatchObject({ durationMinutes: 30 });
  });

  it("holds an all-day booking for the day in the creator's zone", async () => {
    const s = await setup();
    await book(s, { meetingDate: DAY }, "Asia/Tokyo");
    // 10 March in Tokyo is 9 March 15:00 to 10 March 15:00 UTC.
    await expect(book(s, { startsAt: "2027-03-09T15:00:00.000Z", durationMinutes: 30 })).rejects.toMatchObject(taken);
    await expect(book(s, { startsAt: "2027-03-10T15:00:00.000Z", durationMinutes: 30 })).resolves.toBeDefined();
  });

  it("frees the place on cancel and checks again on restore", async () => {
    const s = await setup();
    const first = await book(s);
    await archiveMeeting(s.creatorCtx, s.workspace.id, { meetingId: first.id });
    await book(s);
    await expect(restoreMeeting(s.creatorCtx, s.workspace.id, { meetingId: first.id })).rejects.toMatchObject(taken);
  });

  it("takes no new booking in an archived place but keeps old ones", async () => {
    const s = await setup();
    const first = await book(s);
    await setPlaceArchived(s.ownerCtx, { workspaceId: s.workspace.id, placeId: s.room.id, archived: true });
    await expect(book(s, { startsAt: at("14:00") })).rejects.toMatchObject({ key: "places.archived" });
    const renamed = await updateMeeting(s.creatorCtx, s.workspace.id, { meetingId: first.id, title: "Renamed" });
    expect(renamed.place).toMatchObject({ archived: true });
  });
});

describe("who may move a booking", () => {
  it("refuses another member every change of time or place, and cancel", async () => {
    const s = await setup();
    const meeting = await book(s);
    const change = (input: Parameters<typeof updateMeeting>[2] extends infer T ? Omit<T, "meetingId"> : never) =>
      updateMeeting(s.otherCtx, s.workspace.id, { meetingId: meeting.id, ...input });
    await expect(change({ startsAt: at("13:00") })).rejects.toMatchObject(forbidden);
    await expect(change({ startsAt: null, meetingDate: DAY })).rejects.toMatchObject(forbidden);
    await expect(change({ durationMinutes: 90 })).rejects.toMatchObject(forbidden);
    await expect(change({ placeId: null })).rejects.toMatchObject(forbidden);
    await expect(change({ location: "Cafe" })).rejects.toMatchObject(forbidden);
    await expect(archiveMeeting(s.otherCtx, s.workspace.id, { meetingId: meeting.id })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets another member edit the rest, even when their zone puts the start on another day", async () => {
    const s = await setup();
    const meeting = await book(s);
    const updated = await updateMeeting(
      s.otherCtx,
      s.workspace.id,
      { meetingId: meeting.id, title: "New title", startsAt: meeting.startsAt, meetingDate: "2027-03-11", durationMinutes: 60 },
      { timeZone: "Pacific/Kiritimati" },
    );
    expect(updated).toMatchObject({ title: "New title", meetingDate: DAY, startsAt: meeting.startsAt });
  });

  it("lets the creator and an owner move it, within the clash rule", async () => {
    const s = await setup();
    const meeting = await book(s);
    await book(s, { startsAt: at("15:00") });
    for (const [ctx, time] of [
      [s.creatorCtx, "12:00"],
      [s.ownerCtx, "13:00"],
    ] as const) {
      await expect(updateMeeting(ctx, s.workspace.id, { meetingId: meeting.id, startsAt: at(time) })).resolves.toMatchObject({
        startsAt: at(time),
      });
    }
    await expect(updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, startsAt: at("15:30") })).rejects.toMatchObject(taken);
  });

  it("swaps between a listed place and free text", async () => {
    const s = await setup();
    const meeting = await book(s);
    const free = await updateMeeting(s.creatorCtx, s.workspace.id, { meetingId: meeting.id, placeId: null, location: "Cafe" });
    expect(free).toMatchObject({ place: null, location: "Cafe" });
    const back = await updateMeeting(s.otherCtx, s.workspace.id, { meetingId: meeting.id, placeId: s.room.id });
    expect(back).toMatchObject({ location: null, place: { name: "Room A" } });
  });
});

describe("seeing places", () => {
  it("shows the day, free places, the filter and the feed", async () => {
    const s = await setup();
    const empty = await createPlace(s.ownerCtx, { workspaceId: s.workspace.id, name: "Room B", capacity: null, note: null });
    const meeting = await book(s);
    const columns = await loadPlaceDay(s.otherCtx, s.workspace.id, DAY, "Asia/Tokyo");
    expect(columns.map((c) => [c.name, c.blocks.map((b) => [b.startMinute, b.endMinute])])).toEqual([
      ["Room A", [[19 * 60, 20 * 60]]],
      ["Room B", []],
    ]);
    const free = (time: string) =>
      findFreePlaces(s.otherCtx, s.workspace.id, { date: DAY, time, durationMinutes: 30, timeZone: "UTC" }).then((r) => r.map((p) => p.id));
    expect(await free("10:30")).toEqual([empty.id]);
    expect(await free("11:00")).toHaveLength(2);
    expect(await listMeetingsInRange(s.otherCtx, s.workspace.id, DAY, DAY, { placeId: empty.id })).toEqual([]);
    const page = await listMeetings(s.otherCtx, s.workspace.id, { scope: "upcoming", today: "2000-01-01", placeId: s.room.id });
    expect(page.items.map((m) => [m.id, m.place?.name])).toEqual([[meeting.id, "Room A"]]);
    const events = await buildFeedEvents(s.creatorCtx, "2027-03-01");
    expect(events.find((e) => e.uid === `meeting-${meeting.id}@agile`)?.description).toBe("Room A");
    await expect(loadPlaceDay(s.outsiderCtx, s.workspace.id, DAY, "UTC")).rejects.toMatchObject({ code: "not_found" });
  });
});
