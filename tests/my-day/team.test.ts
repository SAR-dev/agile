import { beforeEach, describe, expect, it, vi } from "vitest";
import { addItem, editSession, setItemHidden, startSession } from "@/lib/my-day/service";
import { teamDay } from "@/lib/my-day/team";
import type { Ctx } from "@/lib/permissions/can";
import { setNow } from "@/lib/time";
import { createIssue } from "../factories/issues";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const DAY = "2026-12-22";

async function setup() {
  const owner = await createUser({ name: "Ana Owner" });
  const member = await createUser({ name: "Ben Member" });
  const outsider = await createUser({ name: "Cara Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx = (user: typeof owner, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return {
    owner,
    member,
    workspace,
    otherWorkspace,
    project,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    outsiderCtx: ctx(outsider, "owner", otherWorkspace.id),
  };
}

async function planWithSession(ctx: Ctx, workspaceId: string, projectId: string, times: { start: string; end: string }, title: string) {
  const issue = await createIssue({ projectId, title });
  const item = await addItem(ctx, workspaceId, { day: DAY, sourceType: "issue", sourceId: issue.id });
  const session = await startSession(ctx, workspaceId, item.id);
  await editSession(ctx, workspaceId, session.id, { startedAt: new Date(times.start), endedAt: new Date(times.end) });
  return { issue, item, session };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("teamDay", () => {
  it("lists everyone who uses My day by name, with titles and covered time", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T20:00:00Z`));
    try {
      await planWithSession(s.ownerCtx, s.workspace.id, s.project.id, { start: `${DAY}T09:00:00Z`, end: `${DAY}T10:00:00Z` }, "Owner work");
      // Two overlapping sessions for the member: covered once, not twice.
      const first = await planWithSession(
        s.memberCtx,
        s.workspace.id,
        s.project.id,
        { start: `${DAY}T11:00:00Z`, end: `${DAY}T12:00:00Z` },
        "Member work",
      );
      const second = await planWithSession(
        s.memberCtx,
        s.workspace.id,
        s.project.id,
        { start: `${DAY}T11:30:00Z`, end: `${DAY}T12:30:00Z` },
        "Member overlap",
      );
      expect(first.item.id).not.toBe(second.item.id);

      const team = await teamDay(s.memberCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
      expect(team.rows.map((row) => row.name)).toEqual(["Ana Owner", "Ben Member"]);
      const [ownerRow, memberRow] = team.rows;
      expect(ownerRow?.seconds).toBe(3600);
      // 11:00-12:30 wall clock = 90 minutes, though the sessions add up to 2 hours.
      expect(memberRow?.seconds).toBe(90 * 60);
      expect(memberRow?.blocks).toHaveLength(2);
      expect(memberRow?.blocks[0]?.startMinute).toBe(11 * 60);
      expect(memberRow?.plan[0]?.source?.target).toContain("Member");
    } finally {
      setNow(null);
    }
  });

  it("leaves hidden items out for every viewer, including their owner", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T20:00:00Z`));
    try {
      const { item } = await planWithSession(
        s.ownerCtx,
        s.workspace.id,
        s.project.id,
        { start: `${DAY}T09:00:00Z`, end: `${DAY}T10:00:00Z` },
        "Secret",
      );
      await setItemHidden(s.ownerCtx, s.workspace.id, item.id, true);
      for (const viewer of [s.ownerCtx, s.memberCtx]) {
        const team = await teamDay(viewer, s.workspace.id, { day: DAY, timeZone: "UTC" });
        expect(team.rows[0]?.blocks).toHaveLength(0);
        expect(team.rows[0]?.seconds).toBe(0);
      }
    } finally {
      setNow(null);
    }
  });

  it("keeps other workspaces out", async () => {
    const s = await setup();
    await expect(teamDay(s.outsiderCtx, s.workspace.id, { day: DAY })).rejects.toThrow();
  });

  it("marks running timers", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T10:00:00Z`));
    try {
      const issue = await createIssue({ projectId: s.project.id });
      const item = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "issue", sourceId: issue.id });
      await startSession(s.ownerCtx, s.workspace.id, item.id);
      const team = await teamDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
      expect(team.rows[0]?.running).toBe(1);
      expect(team.rows[0]?.blocks[0]?.running).toBe(true);
    } finally {
      setNow(null);
    }
  });
});
