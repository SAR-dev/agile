import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { issueDevLinks } from "@/db/schema/api";
import { issueEvents } from "@/db/schema/issues";
import { extractIssueKeys } from "@/lib/devlinks/keys";
import { listDevLinks, upsertDevLink } from "@/lib/devlinks/service";
import { create } from "@/lib/issues/create";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const other = await createUser({ name: "Other" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: other.id, role: "member" });
  const otherWorkspace = await createWorkspace({ ownerId: other.id });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  await createProject({ workspaceId: otherWorkspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, other, workspace, otherWorkspace, ownerCtx: ctxFor(owner.id, "owner"), ctxFor };
}

const prInput = (workspaceId: string, issueKey: string, state: "open" | "merged" = "open") => ({
  workspaceId,
  provider: "github",
  kind: "pr" as const,
  externalId: "123",
  issueKey,
  title: "Paste support",
  url: "https://github.com/x/y/pull/123",
  state,
  actorId: null as string | null,
});

beforeEach(async () => {
  await resetTestDb();
});

describe("issue-key extraction (G3 core)", () => {
  it("extracts deduped keys in order and caps at 10", () => {
    expect(extractIssueKeys(["feat/eng-42-paste", "Fixes ENG-42 and OPS-7, refs ENG-42 again", null, "no keys here"])).toEqual([
      "ENG-42",
      "OPS-7",
    ]);
    const many = Array.from({ length: 15 }, (_, i) => `ENG-${i + 1}`).join(" ");
    expect(extractIssueKeys([many])).toHaveLength(10);
    expect(extractIssueKeys(["lowercase eng-42 and TOOLONGPROJECTKEY-1 and A-1"])).toEqual([]);
  });
});

describe("dev links (G1)", () => {
  it("creates once, then updates state with exactly one event per real change", async () => {
    const s = await setup();
    const issue = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Target", type: "task" });

    const created = await upsertDevLink({ ...prInput(s.workspace.id, issue.key), actorId: s.owner.id });
    expect(created).toMatchObject({ created: true, changed: true });
    expect(created?.link).toMatchObject({ kind: "pr", state: "open", issueKey: issue.key });

    // Redelivery with the same state: no event, still one row.
    const again = await upsertDevLink({ ...prInput(s.workspace.id, issue.key), actorId: s.owner.id });
    expect(again).toMatchObject({ created: false, changed: false });
    expect(await db.select().from(issueDevLinks)).toHaveLength(1);

    const merged = await upsertDevLink({ ...prInput(s.workspace.id, issue.key, "merged"), actorId: s.owner.id });
    expect(merged).toMatchObject({ created: false, changed: true });
    expect(merged?.link.state).toBe("merged");

    const events = await db.select().from(issueEvents).where(eq(issueEvents.type, "dev_link_added"));
    const updates = await db.select().from(issueEvents).where(eq(issueEvents.type, "dev_link_updated"));
    expect(events).toHaveLength(1);
    expect(updates).toHaveLength(1);
    expect(updates[0]?.payload).toMatchObject({ fromState: "open", toState: "merged" });

    const listed = await listDevLinks(s.ownerCtx, s.workspace.id, issue.key);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ state: "merged", title: "Paste support" });
  });

  it("detail-only upserts (checks failed) preserve state and title", async () => {
    const s = await setup();
    const issue = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Target", type: "task" });
    await upsertDevLink({ ...prInput(s.workspace.id, issue.key), actorId: s.owner.id });

    const failed = await upsertDevLink({
      ...prInput(s.workspace.id, issue.key),
      actorId: s.owner.id,
      state: null,
      title: "",
      detail: { checks: "failed" },
    });
    expect(failed).toMatchObject({ created: false, changed: true });
    expect(failed?.link).toMatchObject({ state: "open", title: "Paste support" });
    expect(failed?.link.detail).toMatchObject({ checks: "failed" });

    // Redelivery of the same detail is not a change.
    const again = await upsertDevLink({
      ...prInput(s.workspace.id, issue.key),
      state: null,
      detail: { checks: "failed" },
    });
    expect(again).toMatchObject({ created: false, changed: false });

    // A fresh PR event clears the stale failure via an explicit pending detail.
    const fresh = await upsertDevLink({
      ...prInput(s.workspace.id, issue.key),
      state: "open",
      detail: { checks: "pending" },
    });
    expect(fresh).toMatchObject({ created: false, changed: true });
    expect(fresh?.link.detail).toMatchObject({ checks: "pending" });
  });

  it("ignores unknown keys and cross-workspace collisions", async () => {
    const s = await setup();
    const issue = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Target", type: "task" });
    expect(await upsertDevLink(prInput(s.workspace.id, "ENG-999"))).toBeNull();
    // Same ENG-1 key exists in the other workspace, but this upsert is scoped to ours…
    expect(await upsertDevLink(prInput(s.otherWorkspace.id, issue.key))).toBeNull();
    expect(await db.select().from(issueDevLinks)).toEqual([]);
  });

  it("lists only with issue view access", async () => {
    const s = await setup();
    const outsider = await createUser();
    const issue = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Target", type: "task" });
    await upsertDevLink(prInput(s.workspace.id, issue.key));
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listDevLinks(outsiderCtx, s.workspace.id, issue.key)).rejects.toThrow();
    expect(await listDevLinks(s.ctxFor(s.other.id, "member"), s.workspace.id, issue.key)).toHaveLength(1);
  });
});
