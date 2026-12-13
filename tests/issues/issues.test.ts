import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addIssueLabelAction,
  archiveIssueAction,
  createIssueAction,
  removeIssueLabelAction,
  setIssueStatusAction,
  setIssueWatcherAction,
  toggleWatcherAction,
  updateIssueAction,
} from "@/app/actions/issues";
import { db } from "@/db/index";
import { issues } from "@/db/schema/issues";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { cloneIssue } from "@/lib/issues/clone";
import { create } from "@/lib/issues/create";
import { getByKey, listDeletedIssues, listEvents, listIssues } from "@/lib/issues/read-model";
import { createIssueSchema } from "@/lib/issues/schemas";
import { addLabel, archive, removeLabel, restoreIssue, update } from "@/lib/issues/update";
import type { Ctx } from "@/lib/permissions/can";
import { setProjectMember } from "@/lib/projects/members";
import { formatIssueKey } from "@/lib/utils";
import { createIssue, createIssueLink, createLabel } from "../factories/issues";
import { resetTestDb } from "../factories/test-db";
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

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const outsider = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const secondProject = await createProject({ workspaceId: workspace.id, key: "OPS" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "EXT" });
  const ctx = (user: typeof owner, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return {
    owner,
    member,
    outsider,
    workspace,
    otherWorkspace,
    project,
    secondProject,
    otherProject,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    outsiderCtx: ctx(outsider, "owner", otherWorkspace.id),
  };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function issueCount(): Promise<number> {
  const rows = await db.select({ count: sql<number>`count(*)::int` }).from(issues);
  return rows[0]?.count ?? 0;
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("issue actions: five cases", () => {
  it("rejects an unauthenticated caller without writing", async () => {
    const { workspace, project } = await setup();
    const result = await createIssueAction({ workspaceId: workspace.id, projectKey: project.key, title: "Nope" });
    expect(result).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    expect(await issueCount()).toBe(0);
  });

  it("creates with status, due date and extra watchers; rejects non-member watchers", async () => {
    const { workspace, project, owner, member } = await setup();
    await login(owner);
    const created = await createIssueAction({
      workspaceId: workspace.id,
      projectKey: project.key,
      title: "Parity issue",
      status: "in_progress",
      dueDate: "2026-12-24",
      watcherIds: [member.id],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.status).toBe("in_progress");
    expect(created.data.dueDate).toBe("2026-12-24");
    const watcherIds = created.data.watchers.map((watcher) => watcher.id).sort();
    expect(watcherIds).toEqual([member.id, owner.id].sort());

    const before = await issueCount();
    const invalid = await createIssueAction({
      workspaceId: workspace.id,
      projectKey: project.key,
      title: "Bad watcher",
      watcherIds: ["00000000-0000-4000-8000-000000000099"],
    });
    expect(invalid).toMatchObject({ ok: false, error: { fields: { watcherIds: "invalid" } } });
    expect(await issueCount()).toBe(before);
  });

  it("adds and removes other watchers, rejecting non-members and restricted outsiders (F2)", async () => {
    const { workspace, project, owner, member, outsider, ownerCtx } = await setup();
    await login(owner);
    const created = await createIssueAction({ workspaceId: workspace.id, projectKey: project.key, title: "Watched issue" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const key = created.data.key;

    const added = await setIssueWatcherAction({ workspaceId: workspace.id, key, userId: member.id, watching: true });
    expect(added.ok).toBe(true);
    if (added.ok) expect(added.data.watchers.map((watcher) => watcher.id)).toContain(member.id);

    const removed = await setIssueWatcherAction({ workspaceId: workspace.id, key, userId: member.id, watching: false });
    expect(removed.ok).toBe(true);
    if (removed.ok) expect(removed.data.watchers.map((watcher) => watcher.id)).not.toContain(member.id);

    const invalid = await setIssueWatcherAction({ workspaceId: workspace.id, key, userId: outsider.id, watching: true });
    expect(invalid).toMatchObject({ ok: false, error: { fields: { userId: "invalid" } } });

    // Restricted project: an unlisted member cannot be subscribed (would leak the issue).
    const secret = await createProject({ workspaceId: workspace.id, key: "SEC" });
    await setProjectMember(ownerCtx, workspace.id, "SEC", { userId: owner.id, role: "lead" });
    const secretIssue = await createIssue({ projectId: secret.id, reporterId: owner.id });
    const secretKey = formatIssueKey(secret.key, secretIssue.number);
    const leaked = await setIssueWatcherAction({ workspaceId: workspace.id, key: secretKey, userId: member.id, watching: true });
    expect(leaked).toMatchObject({ ok: false, error: { fields: { userId: "invalid" } } });
  });

  it("returns not found for another workspace and changes nothing", async () => {
    const { workspace, project, outsider } = await setup();
    await login(outsider);
    const result = await createIssueAction({ workspaceId: workspace.id, projectKey: project.key, title: "Cross" });
    expect(result).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await issueCount()).toBe(0);
  });

  it("allows members to create, edit, watch and label but not archive others' issues", async () => {
    const { workspace, project, member, owner, ownerCtx } = await setup();
    await login(member);
    const created = await createIssueAction({ workspaceId: workspace.id, projectKey: project.key, title: "Member issue" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const key = created.data.key;
    expect((await updateIssueAction({ workspaceId: workspace.id, key, title: "Edited" })).ok).toBe(true);
    expect((await toggleWatcherAction({ workspaceId: workspace.id, key })).ok).toBe(true);
    const label = await createLabel({ projectId: project.id });
    expect((await addIssueLabelAction({ workspaceId: workspace.id, key, labelId: label.id })).ok).toBe(true);
    expect((await removeIssueLabelAction({ workspaceId: workspace.id, key, labelId: label.id })).ok).toBe(true);
    const foreign = await createIssue({ projectId: project.id, reporterId: owner.id });
    const foreignKey = formatIssueKey(project.key, foreign.number);
    const blocked = await archiveIssueAction({ workspaceId: workspace.id, key: foreignKey });
    expect(blocked).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(archive(ownerCtx, workspace.id, foreignKey)).resolves.toMatchObject({ status: "todo" });
  });

  it("lets an owner archive and a member archive their own issue", async () => {
    const { workspace, project, member, owner, memberCtx } = await setup();
    const own = await createIssue({ projectId: project.id, reporterId: member.id });
    expect(await archive(memberCtx, workspace.id, formatIssueKey(project.key, own.number))).toMatchObject({ status: "todo" });
    const other = await createIssue({ projectId: project.id, reporterId: owner.id });
    await login(owner);
    expect((await archiveIssueAction({ workspaceId: workspace.id, key: formatIssueKey(project.key, other.number) })).ok).toBe(true);
  });

  it("rejects invalid input without writing", async () => {
    const { workspace, project, owner } = await setup();
    expect(() => createIssueSchema.parse({ workspaceId: workspace.id, projectKey: project.key, title: "" })).toThrow();
    await login(owner);
    const result = await createIssueAction({ workspaceId: workspace.id, projectKey: project.key, title: "" });
    expect(result).toMatchObject({ ok: false, error: { code: "validation" } });
    expect(await issueCount()).toBe(0);
  });
});

describe("clone and restore (A12a)", () => {
  it("clones fields, labels and watchers with a fresh default status and a relates link", async () => {
    const s = await setup();
    const label = await createLabel({ projectId: s.project.id, name: "clone-me" });
    const source = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Source issue",
      type: "task",
      priority: "high",
      estimate: 4,
      dueDate: "2026-12-31",
      labelIds: [label.id],
      watcherIds: [s.member.id],
    });
    await update(s.ownerCtx, s.workspace.id, source.key, { status: "in_progress" });

    const cloned = await cloneIssue(s.ownerCtx, s.workspace.id, source.key);
    expect(cloned.key).not.toBe(source.key);
    expect(cloned).toMatchObject({ title: "Source issue", priority: "high", points: 4, dueDate: "2026-12-31" });
    expect(cloned.status).not.toBe("in_progress");
    expect(cloned.labels.map((entry) => entry.id)).toEqual([label.id]);
    expect(cloned.watchers.map((watcher) => watcher.id)).toContain(s.member.id);
    expect(cloned.watchers.map((watcher) => watcher.id)).toContain(s.owner.id);
    expect(cloned.linked.some((link) => link.issue.key === source.key)).toBe(true);
  });

  it("restores archived issues; only owners or the reporter may restore", async () => {
    const s = await setup();
    const issue = await createIssue({ projectId: s.project.id, reporterId: s.owner.id, title: "Archived one" });
    const key = formatIssueKey(s.project.key, issue.number);
    await archive(s.ownerCtx, s.workspace.id, key);

    expect((await listDeletedIssues(s.ownerCtx, s.workspace.id, "ENG")).map((row) => row.id)).toContain(issue.id);
    expect((await listIssues(s.ownerCtx, s.workspace.id, "ENG")).map((row) => row.id)).not.toContain(issue.id);

    await expect(restoreIssue(s.memberCtx, s.workspace.id, key)).rejects.toBeInstanceOf(ForbiddenError);
    const restored = await restoreIssue(s.ownerCtx, s.workspace.id, key);
    expect(restored.key).toBe(key);
    expect((await listDeletedIssues(s.ownerCtx, s.workspace.id, "ENG")).map((row) => row.id)).not.toContain(issue.id);
    expect((await listIssues(s.ownerCtx, s.workspace.id, "ENG")).map((row) => row.id)).toContain(issue.id);
  });
});

describe("hierarchy rules", () => {
  it("rejects invalid parents and accepts a valid three-level chain", async () => {
    const { workspace, project, secondProject, owner, ownerCtx } = await setup();
    const epic = await createIssue({ projectId: project.id, reporterId: owner.id, type: "epic" });
    const task = await createIssue({ projectId: project.id, reporterId: owner.id, type: "task" });
    const foreignEpic = await createIssue({ projectId: secondProject.id, reporterId: owner.id, type: "epic" });
    const base = { title: "Bad" };
    await expect(create(ownerCtx, workspace.id, { ...base, type: "epic", parentId: epic.id, projectKey: project.key })).rejects.toThrow(
      ValidationError,
    );
    await expect(create(ownerCtx, workspace.id, { ...base, type: "subtask", projectKey: project.key })).rejects.toThrow(ValidationError);
    await expect(create(ownerCtx, workspace.id, { ...base, type: "task", parentId: task.id, projectKey: project.key })).rejects.toThrow(
      ValidationError,
    );
    await expect(
      create(ownerCtx, workspace.id, { ...base, type: "story", parentId: foreignEpic.id, projectKey: project.key }),
    ).rejects.toThrow(ValidationError);
    const story = await createIssue({ projectId: project.id, reporterId: owner.id, type: "story", parentId: epic.id });
    await expect(create(ownerCtx, workspace.id, { ...base, type: "story", parentId: story.id, projectKey: project.key })).rejects.toThrow(
      ValidationError,
    );
    const child = await create(ownerCtx, workspace.id, {
      title: "Child",
      type: "subtask",
      parentId: story.id,
      projectKey: project.key,
    });
    expect(child.parentKey).toBe(formatIssueKey(project.key, story.number));
    expect(child.epicTitle).toBe(epic.title);
    expect(child.children).toHaveLength(0);
    const parent = await getByKey(ownerCtx, workspace.id, formatIssueKey(project.key, story.number));
    expect(parent.children.map((item) => item.key)).toContain(child.key);
    expect(parent.childTotal).toBe(1);
  });

  it("rejects a cycle when reparenting", async () => {
    const { workspace, project, owner, ownerCtx } = await setup();
    const epic = await createIssue({ projectId: project.id, reporterId: owner.id, type: "epic" });
    const story = await createIssue({ projectId: project.id, reporterId: owner.id, type: "story", parentId: epic.id });
    await expect(update(ownerCtx, workspace.id, formatIssueKey(project.key, epic.number), { parentId: story.id })).rejects.toThrow(
      ValidationError,
    );
  });
});

describe("issue invariants", () => {
  it("allocates unique gap-free numbers under concurrency", async () => {
    const { workspace, project, ownerCtx } = await setup();
    const created = await Promise.all(
      Array.from({ length: 5 }, (_, index) => create(ownerCtx, workspace.id, { title: `Parallel ${index}`, projectKey: project.key })),
    );
    expect(created.map((issue) => issue.number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(created.map((issue) => issue.key)).size).toBe(5);
  });

  it("allocates distinct ranks under concurrency, after the project lock", async () => {
    const { workspace, project, ownerCtx } = await setup();
    const created = await Promise.all(
      Array.from({ length: 8 }, (_, index) => create(ownerCtx, workspace.id, { title: `Ranked ${index}`, projectKey: project.key })),
    );
    const ranks = created.map((issue) => issue.rank);
    expect(ranks.every((rank) => Boolean(rank))).toBe(true);
    expect(new Set(ranks).size).toBe(8);
  });

  it("rejects a malformed client-supplied rank on update", async () => {
    const { workspace, project, ownerCtx } = await setup();
    const created = await create(ownerCtx, workspace.id, { title: "Rank guard", projectKey: project.key });
    await expect(update(ownerCtx, workspace.id, created.key, { rank: "!!!not-a-key" })).rejects.toBeInstanceOf(ValidationError);
    const after = (await listIssues(ownerCtx, workspace.id, project.key, { limit: 5 })).find((issue) => issue.key === created.key);
    expect(after?.rank).toBe(created.rank);
  });

  it("records activity, soft deletes and hides archived issues", async () => {
    const { workspace, project, owner, ownerCtx } = await setup();
    const created = await create(ownerCtx, workspace.id, {
      title: "Tracked",
      descriptionJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hello" }] }] },
      projectKey: project.key,
    });
    expect(created.description).toBe("hello");
    expect(created.events.map((event) => event.type)).toContain("created");
    await login(owner);
    const done = await setIssueStatusAction({ workspaceId: workspace.id, key: created.key, status: "done" });
    expect(done.ok).toBe(true);
    if (done.ok) expect(done.data.status).toBe("done");
    expect((await listEvents(ownerCtx, workspace.id, created.key)).map((event) => event.type)).toContain("status_changed");
    const archived = await archive(ownerCtx, workspace.id, created.key);
    expect(archived.events[0]?.type).toBe("deleted");
    await expect(getByKey(ownerCtx, workspace.id, created.key)).rejects.toThrow(NotFoundError);
    expect(await listIssues(ownerCtx, workspace.id, project.key)).toHaveLength(0);
  });

  it("rejects labels from another project or workspace", async () => {
    const { workspace, project, secondProject, otherProject, ownerCtx } = await setup();
    const issue = await create(ownerCtx, workspace.id, { title: "Labelled", projectKey: project.key });
    const local = await createLabel({ projectId: project.id });
    const otherProjectLabel = await createLabel({ projectId: secondProject.id });
    const otherWorkspaceLabel = await createLabel({ projectId: otherProject.id });
    await expect(addLabel(ownerCtx, workspace.id, issue.key, otherProjectLabel.id)).rejects.toThrow(ValidationError);
    await expect(addLabel(ownerCtx, workspace.id, issue.key, otherWorkspaceLabel.id)).rejects.toThrow(ValidationError);
    await expect(
      create(ownerCtx, workspace.id, { title: "Bad label", labelIds: [otherWorkspaceLabel.id], projectKey: project.key }),
    ).rejects.toThrow(ValidationError);
    expect((await addLabel(ownerCtx, workspace.id, issue.key, local.id)).labels).toHaveLength(1);
    expect((await removeLabel(ownerCtx, workspace.id, issue.key, local.id)).labels).toHaveLength(0);
    expect((await listIssues(ownerCtx, workspace.id, project.key, { status: "todo" })).map((row) => row.key)).toContain(issue.key);
  });

  it("reports blocked issues and linked neighbours", async () => {
    const { workspace, project, ownerCtx } = await setup();
    const blocker = await createIssue({ projectId: project.id });
    const blocked = await createIssue({ projectId: project.id });
    await createIssueLink({ sourceId: blocker.id, targetId: blocked.id, type: "blocks" });
    const detail = await getByKey(ownerCtx, workspace.id, formatIssueKey(project.key, blocked.number));
    expect(detail.blocked).toBe(true);
    expect(detail.linked[0]?.type).toBe("is blocked by");
    expect(detail.linked[0]?.issue.key).toBe(formatIssueKey(project.key, blocker.number));
    expect(await listIssues(ownerCtx, workspace.id, project.key, { type: "task", limit: 1 })).toHaveLength(1);
    await expect(getByKey(ownerCtx, workspace.id, "ENG-999")).rejects.toThrow(NotFoundError);
  });
});
