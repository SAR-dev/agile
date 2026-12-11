import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import { db, pool } from "./index";
import {
  comments,
  issueLabels,
  issues,
  issueTypes,
  labels,
  memberships,
  notifications,
  pageComments,
  pageIssueRefs,
  pages,
  pageTemplates,
  pageVersions,
  projectComponents,
  projectReleases,
  projects,
  spaceMembers,
  spaces,
  sprintIssueHistory,
  sprints,
  statuses,
  userSettings,
  users,
  workspaces,
} from "./schema";

const ids = {
  owner: "00000000-0000-4000-8000-000000000001",
  member: "00000000-0000-4000-8000-000000000002",
  viewer: "00000000-0000-4000-8000-000000000003",
  workspace: "00000000-0000-4000-8000-000000000010",
  project: "00000000-0000-4000-8000-000000000020",
  labelFrontend: "00000000-0000-4000-8000-000000000030",
  labelBackend: "00000000-0000-4000-8000-000000000031",
  epic: "00000000-0000-4000-8000-000000000040",
  story: "00000000-0000-4000-8000-000000000041",
  subtask: "00000000-0000-4000-8000-000000000042",
  sprint: "00000000-0000-4000-8000-000000000050",
  sprintHistory: "00000000-0000-4000-8000-000000000051",
  sprintZero: "00000000-0000-4000-8000-000000000052",
  sprintZeroHistory: "00000000-0000-4000-8000-000000000053",
  comment: "00000000-0000-4000-8000-000000000060",
  reply: "00000000-0000-4000-8000-000000000061",
  space: "00000000-0000-4000-8000-000000000070",
  page: "00000000-0000-4000-8000-000000000071",
  pageVersion: "00000000-0000-4000-8000-000000000072",
  pageComment: "00000000-0000-4000-8000-000000000073",
  notification: "00000000-0000-4000-8000-000000000080",
  template: "00000000-0000-4000-8000-000000000090",
  typeEpic: "00000000-0000-4000-8000-0000000000b0",
  typeStory: "00000000-0000-4000-8000-0000000000b1",
  typeTask: "00000000-0000-4000-8000-0000000000b2",
  typeBug: "00000000-0000-4000-8000-0000000000b3",
  typeSubtask: "00000000-0000-4000-8000-0000000000b4",
  releaseDemo: "00000000-0000-4000-8000-0000000000c0",
  componentDemo: "00000000-0000-4000-8000-0000000000c1",
  statusTodo: "00000000-0000-4000-8000-0000000000a0",
  statusInProgress: "00000000-0000-4000-8000-0000000000a1",
  statusDone: "00000000-0000-4000-8000-0000000000a2",
} as const;

/** Demo timestamps are relative to seed time so boards/charts always look alive. */
function daysAgo(days: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date;
}

function dayString(offsetDays: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function doc(text: string): Record<string, unknown> {
  return { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

/** Idempotent demo data. All identities are fictional and use example.test addresses. */
export async function seed(): Promise<void> {
  await db
    .insert(users)
    .values([
      { id: ids.owner, email: "owner@example.test", name: "Demo Owner" },
      { id: ids.member, email: "member@example.test", name: "Demo Member" },
      { id: ids.viewer, email: "viewer@example.test", name: "Demo Viewer" },
    ])
    .onConflictDoNothing();

  await db
    .insert(userSettings)
    .values([{ userId: ids.owner }, { userId: ids.member }, { userId: ids.viewer }])
    .onConflictDoNothing();

  await db
    .insert(workspaces)
    .values({ id: ids.workspace, slug: "demo", name: "Demo Workspace", createdBy: ids.owner })
    .onConflictDoNothing();

  await db
    .insert(memberships)
    .values([
      { workspaceId: ids.workspace, userId: ids.owner, role: "owner" },
      { workspaceId: ids.workspace, userId: ids.member, role: "member" },
      { workspaceId: ids.workspace, userId: ids.viewer, role: "member" },
    ])
    .onConflictDoNothing();

  await db
    .insert(projects)
    .values({
      id: ids.project,
      workspaceId: ids.workspace,
      key: "DEMO",
      name: "Demo Project",
      description: "A sample project for the local environment",
      leadId: ids.owner,
      nextIssueNumber: 4,
    })
    .onConflictDoNothing();

  await db
    .insert(statuses)
    .values([
      { id: ids.statusTodo, workspaceId: ids.workspace, key: "todo", name: "To do", category: "todo", color: "todo", rank: "a0" },
      {
        id: ids.statusInProgress,
        workspaceId: ids.workspace,
        key: "in_progress",
        name: "In progress",
        category: "doing",
        color: "progress",
        rank: "a1",
      },
      { id: ids.statusDone, workspaceId: ids.workspace, key: "done", name: "Done", category: "done", color: "done", rank: "a2" },
    ])
    .onConflictDoNothing();

  await db
    .insert(issueTypes)
    .values([
      { id: ids.typeEpic, workspaceId: ids.workspace, key: "epic", name: "Epic", color: "epic", parentRule: "none", rank: "a0" },
      { id: ids.typeStory, workspaceId: ids.workspace, key: "story", name: "Story", color: "story", parentRule: "epic_child", rank: "a1" },
      { id: ids.typeTask, workspaceId: ids.workspace, key: "task", name: "Task", color: "task", parentRule: "epic_child", rank: "a2" },
      { id: ids.typeBug, workspaceId: ids.workspace, key: "bug", name: "Bug", color: "bug", parentRule: "epic_child", rank: "a3" },
      {
        id: ids.typeSubtask,
        workspaceId: ids.workspace,
        key: "subtask",
        name: "Subtask",
        color: "task",
        parentRule: "subtask",
        rank: "a4",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(labels)
    .values([
      { id: ids.labelFrontend, projectId: ids.project, name: "frontend", color: "#3b82f6" },
      { id: ids.labelBackend, projectId: ids.project, name: "backend", color: "#10b981" },
    ])
    .onConflictDoNothing();

  await db
    .insert(projectReleases)
    .values({
      id: ids.releaseDemo,
      projectId: ids.project,
      name: "v1.0 Launch",
      state: "active",
      startDate: dayString(-21),
      releaseDate: dayString(14),
    })
    .onConflictDoNothing();

  await db
    .insert(projectComponents)
    .values({ id: ids.componentDemo, projectId: ids.project, name: "Onboarding", leadId: ids.member })
    .onConflictDoNothing();

  await db
    .insert(sprints)
    .values([
      {
        id: ids.sprint,
        projectId: ids.project,
        name: "Demo Sprint 1",
        goal: "Get the demo ready",
        state: "planned",
        startDate: dayString(-7),
        endDate: dayString(7),
      },
      {
        id: ids.sprintZero,
        projectId: ids.project,
        name: "Demo Sprint 0",
        goal: "Walk before running",
        state: "completed",
        startDate: dayString(-28),
        endDate: dayString(-14),
        startedAt: daysAgo(28),
        completedAt: daysAgo(14),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(issues)
    .values([
      {
        id: ids.epic,
        projectId: ids.project,
        number: 1,
        typeId: ids.typeEpic,
        releaseId: ids.releaseDemo,
        componentId: ids.componentDemo,
        title: "Demo launch",
        descriptionJson: doc("An epic that groups the demo work."),
        descriptionText: "An epic that groups the demo work.",
        statusId: ids.statusTodo,
        priority: "high",
        reporterId: ids.owner,
        assigneeId: ids.owner,
        rank: "a0",
        createdAt: daysAgo(21),
        updatedAt: daysAgo(2),
      },
      {
        id: ids.story,
        projectId: ids.project,
        number: 2,
        typeId: ids.typeStory,
        releaseId: ids.releaseDemo,
        componentId: ids.componentDemo,
        parentId: ids.epic,
        title: "Set up the demo workspace",
        descriptionJson: doc("Invite the demo team and create a project."),
        descriptionText: "Invite the demo team and create a project.",
        statusId: ids.statusInProgress,
        reporterId: ids.owner,
        assigneeId: ids.member,
        sprintId: ids.sprint,
        estimate: "3.0",
        rank: "a1",
        createdAt: daysAgo(18),
        updatedAt: daysAgo(1),
      },
      {
        id: ids.subtask,
        projectId: ids.project,
        number: 3,
        typeId: ids.typeSubtask,
        parentId: ids.story,
        title: "Write the welcome page",
        descriptionJson: doc("Draft a short welcome page in the wiki."),
        descriptionText: "Draft a short welcome page in the wiki.",
        statusId: ids.statusTodo,
        reporterId: ids.owner,
        assigneeId: ids.member,
        estimate: "1.0",
        rank: "a2",
        createdAt: daysAgo(12),
        updatedAt: daysAgo(3),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(issueLabels)
    .values([
      { issueId: ids.story, labelId: ids.labelFrontend },
      { issueId: ids.subtask, labelId: ids.labelBackend },
    ])
    .onConflictDoNothing();

  await db
    .insert(sprintIssueHistory)
    .values([
      { id: ids.sprintHistory, sprintId: ids.sprint, issueId: ids.story, estimateAtAdd: "3.0" },
      {
        id: ids.sprintZeroHistory,
        sprintId: ids.sprintZero,
        issueId: ids.subtask,
        addedAt: daysAgo(25),
        removedAt: daysAgo(14),
        outcome: "completed",
        estimateAtAdd: "1.0",
        estimateAtEnd: "1.0",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(comments)
    .values([
      {
        id: ids.comment,
        issueId: ids.story,
        authorId: ids.member,
        bodyJson: doc("I can take this one."),
        bodyText: "I can take this one.",
      },
      {
        id: ids.reply,
        issueId: ids.story,
        authorId: ids.owner,
        parentCommentId: ids.comment,
        bodyJson: doc("Thanks!"),
        bodyText: "Thanks!",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(spaces)
    .values({
      id: ids.space,
      workspaceId: ids.workspace,
      key: "DOCS",
      name: "Documentation",
      description: "Demo docs",
      createdBy: ids.owner,
    })
    .onConflictDoNothing();

  await db.insert(spaceMembers).values({ spaceId: ids.space, userId: ids.member, access: "edit" }).onConflictDoNothing();

  await db
    .insert(pages)
    .values({
      id: ids.page,
      spaceId: ids.space,
      title: "Welcome",
      rank: "a0",
      contentText: "Welcome to the demo wiki.",
      createdBy: ids.owner,
    })
    .onConflictDoNothing();

  await db
    .insert(pageVersions)
    .values({
      id: ids.pageVersion,
      pageId: ids.page,
      versionNumber: 1,
      title: "Welcome",
      contentJson: doc("Welcome to the demo wiki."),
      authorId: ids.owner,
    })
    .onConflictDoNothing();

  await db.update(pages).set({ currentVersionId: ids.pageVersion }).where(eq(pages.id, ids.page));

  await db
    .insert(pageTemplates)
    .values({
      id: ids.template,
      workspaceId: ids.workspace,
      name: "Demo template",
      description: "A seeded workspace template for the screenshot job.",
      contentJson: doc("Template body"),
      isBuiltin: false,
      createdBy: ids.owner,
    })
    .onConflictDoNothing();

  await db
    .insert(pageComments)
    .values({ id: ids.pageComment, pageId: ids.page, authorId: ids.member, bodyJson: doc("Looks good."), bodyText: "Looks good." })
    .onConflictDoNothing();

  await db.insert(pageIssueRefs).values({ pageId: ids.page, issueId: ids.story }).onConflictDoNothing();

  await db
    .insert(notifications)
    .values({
      id: ids.notification,
      userId: ids.member,
      actorId: ids.owner,
      workspaceId: ids.workspace,
      type: "assigned",
      issueId: ids.story,
      payload: { issueKey: "DEMO-2" },
    })
    .onConflictDoNothing();

  logger.info("Seed complete");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seed()
    .catch((error: unknown) => {
      logger.error({ err: error }, "Seed failed");
      process.exitCode = 1;
    })
    .finally(() => {
      void pool.end();
    });
}
