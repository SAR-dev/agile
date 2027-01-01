import { beforeEach, describe, expect, it, vi } from "vitest";
import { followUpFormValues, nextWeeklyDate } from "@/components/meetings/follow-up";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  addActionItem,
  archiveMeeting,
  createMeeting,
  createTicketFromActionItem,
  getMeeting,
  listMeetings,
  setActionItemDone,
  updateActionItem,
  updateMeeting,
} from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { publish } from "@/lib/wiki/drafts";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  for (const key of ["DOCS", "OTHER"]) await createSpace(ctx, workspace.id, { key, name: key });
  const create = (spaceKey: string, previousMeetingId?: string) =>
    createMeeting(ctx, workspace.id, {
      spaceKey,
      title: "Weekly",
      meetingDate: "2027-01-04",
      attendeeIds: [owner.id],
      previousMeetingId,
    });
  return { ctx, workspace, create };
}

describe("meeting series", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("links both ways and keeps the first meeting's id as the series, without touching the source", async () => {
    const { ctx, workspace, create } = await setup();
    const first = await create("DOCS");
    const second = await create("DOCS", first.id);
    const third = await create("DOCS", second.id);

    const source = await getMeeting(ctx, workspace.id, first.id);
    expect(source.series?.next?.id).toBe(second.id);
    expect(source.updatedAt).toBe(first.updatedAt);
    expect((await getMeeting(ctx, workspace.id, second.id)).series).toMatchObject({ previous: { id: first.id }, next: { id: third.id } });
  });

  it("allows one follow-up per meeting, also when two are created at once", async () => {
    const { create } = await setup();
    const first = await create("DOCS");
    const results = await Promise.allSettled([create("DOCS", first.id), create("DOCS", first.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(create("DOCS", first.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("refuses an archived source and one from another workspace", async () => {
    const { ctx, workspace, create } = await setup();
    const first = await create("DOCS");
    await archiveMeeting(ctx, workspace.id, { meetingId: first.id });
    await expect(create("DOCS", first.id)).rejects.toBeInstanceOf(ValidationError);
    const other = await setup();
    await expect(other.create("DOCS", first.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("copies the agenda headings, not the notes, only within the same space", async () => {
    const { ctx, workspace, create } = await setup();
    const first = await create("DOCS");
    await publish(ctx, workspace.id, "DOCS", first.agenda?.pageId ?? "", {
      title: "Weekly",
      contentJson: {
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Blockers" }] },
          { type: "paragraph", content: [{ type: "text", text: "secret note" }] },
        ],
      } as never,
      message: null,
      baseVersionId: null,
      force: true,
    });
    const text = async (pageId: string) => {
      const { testDb } = await import("../factories/test-db");
      const { pageVersions } = await import("@/db/schema/wiki");
      const rows = await testDb.select().from(pageVersions);
      return JSON.stringify(rows.filter((row) => row.pageId === pageId).map((row) => row.contentJson));
    };
    const same = await create("DOCS", first.id);
    expect(await text(same.agenda?.pageId ?? "")).toContain("Blockers");
    expect(await text(same.agenda?.pageId ?? "")).not.toContain("secret note");

    const elsewhere = await create("OTHER", same.id);
    expect(await text(elsewhere.agenda?.pageId ?? "")).not.toContain("Blockers");
  });
});

describe("carry-over", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("copies only unfinished items, counts them once and freezes the originals", async () => {
    const { ctx, workspace, create } = await setup();
    const first = await create("DOCS");
    await addActionItem(ctx, workspace.id, { meetingId: first.id, label: "Finished" });
    const both = await addActionItem(ctx, workspace.id, { meetingId: first.id, label: "Open", dueDate: "2027-01-08" });
    const [finished, open] = both.actionItems;
    const done = await setActionItemDone(ctx, workspace.id, { meetingId: first.id, actionItemId: finished?.id ?? "", done: true });
    expect(done.openActionItemCount).toBe(1);

    const second = await create("DOCS", first.id);
    expect(second.actionItems.map((item) => [item.label, item.dueDate])).toEqual([["Open", "2027-01-08"]]);
    expect(second.openActionItemCount).toBe(1);

    const source = await getMeeting(ctx, workspace.id, first.id);
    expect(source).toMatchObject({ actionItemCount: 1, openActionItemCount: 0 });
    expect(source.actionItems.find((item) => item.label === "Open")?.carriedOver).toBe(true);
    const listed = await listMeetings(ctx, workspace.id, { scope: "upcoming", today: "2000-01-01" });
    expect(listed.items.reduce((sum, meeting) => sum + meeting.openActionItemCount, 0)).toBe(1);

    const original = { meetingId: first.id, actionItemId: open?.id ?? "" };
    await expect(setActionItemDone(ctx, workspace.id, { ...original, done: true })).rejects.toBeInstanceOf(ValidationError);
    await expect(updateActionItem(ctx, workspace.id, { ...original, label: "x" })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTicketFromActionItem(ctx, workspace.id, { ...original, projectKey: "ENG" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("can reopen an item and shows the previous outcomes", async () => {
    const { ctx, workspace, create } = await setup();
    const first = await create("DOCS");
    const added = await addActionItem(ctx, workspace.id, { meetingId: first.id, label: "Item" });
    const item = { meetingId: first.id, actionItemId: added.actionItems[0]?.id ?? "" };
    await setActionItemDone(ctx, workspace.id, { ...item, done: true });
    expect((await setActionItemDone(ctx, workspace.id, { ...item, done: false })).openActionItemCount).toBe(1);
    await updateMeeting(ctx, workspace.id, { meetingId: first.id, outcomes: "Ship it" });
    expect((await create("DOCS", first.id)).series?.previous?.outcomes).toBe("Ship it");
  });
});

describe("follow-up prefill", () => {
  it("moves by whole weeks to a date that is not in the past", () => {
    expect(nextWeeklyDate("2027-01-04", "2027-01-01")).toBe("2027-01-11");
    expect(nextWeeklyDate("2026-12-07", "2027-01-01")).toBe("2027-01-04");
  });

  it("drops people who left and projects the viewer cannot tag", () => {
    const values = followUpFormValues(
      {
        title: "Weekly",
        meetingDate: "2027-01-04",
        startsAt: null,
        durationMinutes: null,
        kind: "other",
        location: null,
        videoUrl: null,
        projectKey: "HID",
        attendees: [{ id: "a" }, { id: "gone" }],
      } as never,
      { spaceKey: "DOCS", today: "2027-01-01", members: [{ id: "a" }], projects: [] },
    );
    expect(values).toMatchObject({ date: "2027-01-11", projectKey: "", attendeeIds: ["a"], spaceKey: "DOCS" });
  });
});
