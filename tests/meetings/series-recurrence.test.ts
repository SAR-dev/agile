import { asc, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { meetingActionItems, meetingRecurrences, meetings } from "@/db/schema/meetings";
import { buildFeedEvents } from "@/lib/feeds/service";
import { addActionItem, archiveMeeting, createMeeting, getMeeting, updateMeeting } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { createPlace } from "@/lib/places/service";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb, testDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const ZONE = "America/New_York";
/** 09:00 in New York on the Mondays around the 14 March 2027 change. */
const FIRST = "2027-03-01T14:00:00.000Z";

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

type Extra = Partial<Parameters<typeof createMeeting>[2]>;

function series(s: S, extra: Extra = {}) {
  return createMeeting(
    s.creatorCtx,
    s.workspace.id,
    {
      spaceKey: "DOCS",
      title: "Weekly sync",
      attendeeIds: [s.creator.id],
      placeId: s.room.id,
      startsAt: FIRST,
      durationMinutes: 60,
      repeat: { frequency: "weekly", count: 4 },
      ...extra,
    },
    "en",
    { timeZone: ZONE },
  );
}

const rows = () => testDb.select().from(meetings).orderBy(asc(meetings.meetingDate), asc(meetings.startsAt));
const starts = async () => (await rows()).map((row) => row.startsAt?.toISOString());
const pageCount = async () => Number((await testDb.execute(sql`select count(*) as n from pages where archived_at is null`)).rows[0]?.n);
const nth = async (index: number) => {
  const row = (await rows())[index];
  if (!row) throw new Error("missing occurrence");
  return row;
};

beforeEach(async () => {
  await resetTestDb();
});

describe("creating a series", () => {
  it("keeps the local time across daylight saving, books every room slot and shares one agenda", async () => {
    const s = await setup();
    const first = await series(s);
    const all = await rows();
    expect(await starts()).toEqual([
      "2027-03-01T14:00:00.000Z",
      "2027-03-08T14:00:00.000Z",
      "2027-03-15T13:00:00.000Z",
      "2027-03-22T13:00:00.000Z",
    ]);
    expect(all.every((row) => row.bookedFrom !== null && row.placeId === s.room.id && row.timeZone === ZONE)).toBe(true);
    expect(new Set(all.map((row) => row.agendaPageId)).size).toBe(1);
    expect(await pageCount()).toBe(1);
    expect(first.recurrence).toMatchObject({ frequency: "weekly" });
    expect(first.series?.next?.meetingDate).toBe("2027-03-08");
  });

  it("lists every clashing date and creates nothing", async () => {
    const s = await setup();
    for (const date of ["2027-03-08", "2027-03-22"]) {
      await createMeeting(s.otherCtx, s.workspace.id, {
        spaceKey: "DOCS",
        title: "Held",
        attendeeIds: [],
        placeId: s.room.id,
        meetingDate: date,
      });
    }
    await expect(series(s)).rejects.toMatchObject({ key: "meetings.seriesClash", values: { dates: "2027-03-08, 2027-03-22" } });
    expect(await rows()).toHaveLength(2);
    expect(await testDb.select().from(meetingRecurrences)).toHaveLength(0);
    expect(await pageCount()).toBe(2);
  });

  it("refuses a series that is too long", async () => {
    const s = await setup();
    await expect(series(s, { repeat: { frequency: "daily", until: "2028-03-01" } })).rejects.toMatchObject({
      key: "meetings.seriesTooLong",
    });
  });
});

describe("changing one occurrence", () => {
  it("moves only that one, and it keeps its own action items", async () => {
    const s = await setup();
    await series(s);
    const second = await nth(1);
    await addActionItem(s.creatorCtx, s.workspace.id, { meetingId: second.id, label: "Book flights" });
    await updateMeeting(
      s.creatorCtx,
      s.workspace.id,
      { meetingId: second.id, startsAt: "2027-03-09T20:00:00.000Z", title: "Moved" },
      { timeZone: "Asia/Tokyo" },
    );
    const all = await rows();
    // The day is read in the series' zone, not the editor's.
    expect(all[1]).toMatchObject({ meetingDate: "2027-03-09", occurrenceDate: "2027-03-08", title: "Moved" });
    expect(all.map((row) => row.title).filter((title) => title === "Weekly sync")).toHaveLength(3);
    expect(await testDb.select().from(meetingActionItems).where(eq(meetingActionItems.meetingId, second.id))).toHaveLength(1);
    expect((await getMeeting(s.creatorCtx, s.workspace.id, (await nth(2)).id)).actionItems).toHaveLength(0);
  });

  it("applies the booking rule to a later occurrence", async () => {
    const s = await setup();
    await series(s);
    const third = await nth(2);
    const input = { meetingId: third.id, startsAt: "2027-03-16T13:00:00.000Z" };
    for (const seriesScope of ["this", "following"] as const) {
      await expect(updateMeeting(s.otherCtx, s.workspace.id, { ...input, seriesScope })).rejects.toMatchObject({
        key: "meetings.bookingForbidden",
      });
    }
    await expect(archiveMeeting(s.otherCtx, s.workspace.id, { meetingId: third.id, seriesScope: "following" })).rejects.toMatchObject({
      code: "forbidden",
    });
  });
});

describe("this and following", () => {
  it("changes the time from there on, keeping a moved occurrence on its day", async () => {
    const s = await setup();
    await series(s);
    await updateMeeting(s.creatorCtx, s.workspace.id, { meetingId: (await nth(2)).id, startsAt: "2027-03-17T13:00:00.000Z" });
    // 10:00 in New York on 8 March.
    await updateMeeting(s.creatorCtx, s.workspace.id, {
      meetingId: (await nth(1)).id,
      startsAt: "2027-03-08T15:00:00.000Z",
      seriesScope: "following",
    });
    expect(await starts()).toEqual([
      "2027-03-01T14:00:00.000Z",
      "2027-03-08T15:00:00.000Z",
      "2027-03-17T14:00:00.000Z",
      "2027-03-22T14:00:00.000Z",
    ]);
    expect((await rows()).map((row) => row.bookedFrom?.toISOString())).toEqual(await starts());
  });

  it("restarts the pattern on a new day, even when the series lands on its own old slots", async () => {
    const s = await setup();
    await series(s);
    await updateMeeting(s.creatorCtx, s.workspace.id, {
      meetingId: (await nth(1)).id,
      startsAt: "2027-03-15T13:00:00.000Z",
      seriesScope: "following",
    });
    const all = await rows();
    expect(all.map((row) => row.meetingDate)).toEqual(["2027-03-01", "2027-03-15", "2027-03-22", "2027-03-29"]);
    expect(all.map((row) => row.occurrenceDate)).toEqual(all.map((row) => row.meetingDate));
    expect(all.every((row) => row.bookedFrom !== null)).toBe(true);
    expect(new Set(all.map((row) => row.recurrenceId)).size).toBe(2);
    expect(await testDb.select().from(meetingRecurrences)).toHaveLength(2);
  });

  it("lists the clashing dates and changes nothing", async () => {
    const s = await setup();
    await series(s);
    await createMeeting(s.otherCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "Held",
      attendeeIds: [],
      placeId: s.room.id,
      startsAt: "2027-03-22T18:00:00.000Z",
      durationMinutes: 60,
    });
    const before = await starts();
    await expect(
      updateMeeting(s.creatorCtx, s.workspace.id, {
        meetingId: (await nth(0)).id,
        startsAt: "2027-03-01T19:00:00.000Z",
        seriesScope: "following",
      }),
    ).rejects.toMatchObject({ key: "meetings.seriesClash", values: { dates: "2027-03-22" } });
    expect(await starts()).toEqual(before);
  });

  it("carries only what changed to the later meetings", async () => {
    const s = await setup();
    await series(s);
    await updateMeeting(s.creatorCtx, s.workspace.id, { meetingId: (await nth(2)).id, title: "Special" });
    await updateMeeting(s.creatorCtx, s.workspace.id, {
      meetingId: (await nth(1)).id,
      title: "Weekly sync",
      kind: "review",
      outcomes: "Only here",
      attendeeIds: [],
      seriesScope: "following",
    });
    const all = await rows();
    expect(all.map((row) => row.title)).toEqual(["Weekly sync", "Weekly sync", "Special", "Weekly sync"]);
    expect(all.map((row) => row.kind)).toEqual(["other", "review", "review", "review"]);
    expect(all.map((row) => row.outcomes)).toEqual([null, "Only here", null, null]);
    const attendees = await Promise.all(all.map(async (row) => (await getMeeting(s.creatorCtx, s.workspace.id, row.id)).attendees.length));
    expect(attendees).toEqual([1, 0, 0, 0]);
  });

  it("cancels that occurrence and the later ones, freeing their rooms", async () => {
    const s = await setup();
    await series(s);
    await archiveMeeting(s.creatorCtx, s.workspace.id, { meetingId: (await nth(2)).id, seriesScope: "following" });
    const all = await rows();
    expect(all.map((row) => row.archivedAt !== null)).toEqual([false, false, true, true]);
    expect(all.map((row) => row.bookedFrom !== null)).toEqual([true, true, false, false]);
  });
});

describe("calendar feed of a series", () => {
  it("keeps each occurrence's entry when one is moved, and drops cancelled ones", async () => {
    const s = await setup();
    await series(s);
    const feed = async () => (await buildFeedEvents(s.creatorCtx, "2027-03-01")).filter((event) => event.uid.startsWith("meeting-"));
    const before = await feed();
    expect(before).toHaveLength(4);

    const moved = await nth(1);
    const cancelled = await nth(2);
    await updateMeeting(s.creatorCtx, s.workspace.id, { meetingId: moved.id, startsAt: "2027-03-09T15:00:00.000Z" }, { timeZone: ZONE });
    await archiveMeeting(s.creatorCtx, s.workspace.id, { meetingId: cancelled.id });

    const after = await feed();
    expect(after.map((event) => event.uid).sort()).toEqual(
      before
        .map((event) => event.uid)
        .filter((uid) => uid !== `meeting-${cancelled.id}@agile`)
        .sort(),
    );
    const entry = after.find((event) => event.uid === `meeting-${moved.id}@agile`);
    expect(entry?.startsAt).toBe("2027-03-09T15:00:00.000Z");
    expect(entry?.revision?.updatedAt.getTime()).toBeGreaterThan(moved.updatedAt.getTime());
  });
});
