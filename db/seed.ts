import { fileURLToPath } from "node:url";
import { and, eq, inArray, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { db, pool } from "./index";
import {
  comments,
  issueLabels,
  issues,
  issueTypes,
  labels,
  meetingActionItems,
  meetingAttendees,
  meetings,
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
import { seedDemoData } from "./seed-demo";
import { SEED_EMAILS, SEED_IDS } from "./seed-ids";

export { SEED_IDS };

const ids = SEED_IDS;

/**
 * Demo timestamps are relative to seed time so boards/charts always look
 * alive. Set SEED_NOW_ISO (e.g. 2026-12-13T09:00:00Z) to freeze the clock
 * for reproducible demo data/screenshots.
 */
export function seedNow(): Date {
  const frozen = process.env.SEED_NOW_ISO;
  if (!frozen) return new Date();
  const parsed = new Date(frozen);
  if (Number.isNaN(parsed.getTime())) throw new Error(`SEED_NOW_ISO is not a valid date: ${frozen}`);
  return parsed;
}

export function daysAgo(days: number): Date {
  const date = seedNow();
  date.setUTCDate(date.getUTCDate() - days);
  return date;
}

export function dayString(offsetDays: number): string {
  const date = seedNow();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

export function doc(text: string): Record<string, unknown> {
  return { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

/** Idempotent base demo data. All identities are fictional and use example.test addresses. */
export async function seedBase(): Promise<void> {
  // Remove e2e leftovers from previous runs against this demo database
  // (spec-created issues such as "Digest mention <epoch-ms>"), which would
  // otherwise accumulate in project numbering and dominate screenshots.
  const leftoverIds = (
    await db
      .select({ id: issues.id })
      .from(issues)
      .where(and(eq(issues.projectId, ids.project), sql`${issues.title} ~* '(mention [0-9]{10,}|\be2e\b)'`))
  ).map((row) => row.id);
  if (leftoverIds.length > 0) {
    await db.delete(comments).where(inArray(comments.issueId, leftoverIds));
    await db.delete(issues).where(inArray(issues.id, leftoverIds));
  }
  // The admin is a system admin only (no workspace membership): system admins
  // can sign in without one, and /admin/* is gated on system_role alone.
  await db
    .insert(users)
    .values([
      { id: ids.owner, email: SEED_EMAILS.owner, name: "Demo Owner" },
      { id: ids.member, email: SEED_EMAILS.member, name: "Demo Member" },
      { id: ids.viewer, email: SEED_EMAILS.viewer, name: "Demo Viewer" },
      { id: ids.admin, email: SEED_EMAILS.admin, name: "Demo Admin", systemRole: "admin" },
    ])
    .onConflictDoNothing();

  await db
    .insert(userSettings)
    .values([{ userId: ids.owner }, { userId: ids.member }, { userId: ids.viewer }, { userId: ids.admin }])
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
      { id: ids.labelFrontend, projectId: ids.project, name: "frontend", color: "blue" },
      { id: ids.labelBackend, projectId: ids.project, name: "backend", color: "green" },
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
      projectId: ids.project,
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

  const seedMeetingDate = seedNow().toISOString().slice(0, 10);
  await db
    .insert(meetings)
    .values({
      id: ids.meeting,
      projectId: ids.project,
      agendaPageId: ids.page,
      title: "Weekly sync",
      meetingDate: seedMeetingDate,
      outcomes: "Welcome page ships this week.",
      createdBy: ids.owner,
    })
    .onConflictDoNothing();
  await db
    .insert(meetingAttendees)
    .values([
      { meetingId: ids.meeting, userId: ids.owner },
      { meetingId: ids.meeting, userId: ids.member },
    ])
    .onConflictDoNothing();
  await db
    .insert(meetingActionItems)
    .values({ id: ids.meetingActionItem, meetingId: ids.meeting, label: "Demo action item", rank: "a0" })
    .onConflictDoNothing();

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

  logger.info("Seed complete (base)");
}

export type SeedProfile = "base" | "demo";

const SEED_PROFILES: readonly SeedProfile[] = ["base", "demo"];

/** Validates a profile name from the CLI flag or SEED_PROFILE; the message lists the valid ones. */
export function parseSeedProfile(value: string | undefined): SeedProfile {
  if (value === undefined || value === "") return "demo";
  if ((SEED_PROFILES as readonly string[]).includes(value)) return value as SeedProfile;
  throw new Error(`Unknown seed profile "${value}". Use one of: ${SEED_PROFILES.join(", ")}.`);
}

/** The rich demo: the base workspace plus extra projects, sprints and wiki content. Strictly additive. */
export async function seedDemo(): Promise<void> {
  await seedBase();
  await seedDemoData();
}

/**
 * Seeds one profile. The programmatic default stays `base` so every existing caller
 * (tests, screenshots, reset) keeps today's data; only the CLI defaults to `demo`.
 */
export async function seed(profile: SeedProfile = "base"): Promise<void> {
  if (profile === "base") await seedBase();
  else await seedDemo();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const flag = process.argv.find((value) => value.startsWith("--profile="))?.slice("--profile=".length);
  seed(parseSeedProfile(flag ?? process.env.SEED_PROFILE))
    .catch((error: unknown) => {
      logger.error({ err: error }, "Seed failed");
      process.exitCode = 1;
    })
    .finally(() => {
      void pool.end();
    });
}
