import { beforeEach, describe, expect, it, vi } from "vitest";
import { archiveMeeting, createMeeting, listMeetingsInRange } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const ownerCtx = ctxFor(owner.id, "owner");
  await createSpace(ownerCtx, workspace.id, { key: "DOCS", name: "Docs" });
  return { owner, workspace, ownerCtx, memberCtx: ctxFor(member.id, "member") };
}

type S = Awaited<ReturnType<typeof setup>>;

function make(
  s: S,
  title: string,
  extra: { meetingDate?: string; startsAt?: string; projectKey?: string; kind?: "standup" | "retro" | "other" } = {},
) {
  return createMeeting(s.ownerCtx, s.workspace.id, {
    spaceKey: "DOCS",
    title,
    attendeeIds: [],
    ...(extra.startsAt ? {} : { meetingDate: extra.meetingDate ?? "2026-12-16" }),
    ...extra,
  });
}

const DEC = ["2026-12-01", "2026-12-31"] as const;
const titles = (rows: { title: string }[]) => rows.map((row) => row.title);

beforeEach(async () => {
  await resetTestDb();
});

describe("listMeetingsInRange", () => {
  it("includes both bounds and nothing outside them", async () => {
    const s = await setup();
    await make(s, "Before", { meetingDate: "2026-11-30" });
    await make(s, "First day", { meetingDate: "2026-12-01" });
    await make(s, "Last day", { meetingDate: "2026-12-31" });
    await make(s, "After", { meetingDate: "2027-01-01" });
    const rows = await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC);
    expect(titles(rows)).toEqual(["First day", "Last day"]);
  });

  it("orders by day, all-day first, then start time, then title", async () => {
    const s = await setup();
    await make(s, "Late standup", { startsAt: "2026-12-16T15:00:00Z" });
    await make(s, "Early standup", { startsAt: "2026-12-16T09:00:00Z" });
    await make(s, "Zeta all day", { meetingDate: "2026-12-16" });
    await make(s, "Alpha all day", { meetingDate: "2026-12-16" });
    await make(s, "Next day", { meetingDate: "2026-12-17" });
    const rows = await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC);
    expect(titles(rows)).toEqual(["Alpha all day", "Zeta all day", "Early standup", "Late standup", "Next day"]);
  });

  it("filters by title, kind and project tag, and lists untagged meetings without a project filter", async () => {
    const s = await setup();
    await make(s, "Sprint retro", { kind: "retro", projectKey: "ENG" });
    await make(s, "Daily standup", { kind: "standup", projectKey: "OPS" });
    await make(s, "All hands");
    const all = await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC);
    expect(titles(all).sort()).toEqual(["All hands", "Daily standup", "Sprint retro"]);

    expect(titles(await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC, { query: "STAND" }))).toEqual(["Daily standup"]);
    expect(titles(await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC, { kind: "retro" }))).toEqual(["Sprint retro"]);
    expect(titles(await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC, { projectKey: "OPS" }))).toEqual(["Daily standup"]);
    // The tag filter for a project that does not exist matches nothing.
    expect(await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC, { projectKey: "NOPE" })).toEqual([]);
  });

  it("treats the search as text, not as a pattern", async () => {
    const s = await setup();
    await make(s, "100% done");
    await make(s, "Plain");
    expect(titles(await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC, { query: "100%" }))).toEqual(["100% done"]);
    expect(await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC, { query: "%" })).toHaveLength(1);
  });

  it("hides archived meetings unless asked", async () => {
    const s = await setup();
    const old = await make(s, "Old sync");
    await make(s, "Live sync");
    await archiveMeeting(s.ownerCtx, s.workspace.id, { meetingId: old.id });
    expect(titles(await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC))).toEqual(["Live sync"]);
    const withArchived = await listMeetingsInRange(s.memberCtx, s.workspace.id, ...DEC, { includeArchived: true });
    expect(titles(withArchived).sort()).toEqual(["Live sync", "Old sync"]);
    expect(withArchived.find((row) => row.title === "Old sync")?.archivedAt).not.toBeNull();
  });

  it("never returns another workspace's meetings", async () => {
    const mine = await setup();
    const theirs = await setup();
    await make(mine, "Mine");
    await make(theirs, "Theirs");
    expect(titles(await listMeetingsInRange(mine.memberCtx, mine.workspace.id, ...DEC))).toEqual(["Mine"]);
    expect(titles(await listMeetingsInRange(theirs.ownerCtx, theirs.workspace.id, ...DEC))).toEqual(["Theirs"]);
    // A member of one workspace cannot read the other's window at all.
    await expect(listMeetingsInRange(mine.memberCtx, theirs.workspace.id, ...DEC)).rejects.toThrow();
  });
});
