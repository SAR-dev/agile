import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import { rankBetween } from "../lib/rank";
import { db } from "./index";
import {
  commentReactions,
  comments,
  issueChecklistItems,
  issueEvents,
  issueLabels,
  issueLinks,
  issues,
  issueWatchers,
  labels,
  meetingActionItems,
  meetingAttendees,
  meetings,
  notifications,
  pageBacklinks,
  pageComments,
  pageIssueRefs,
  pageLabels,
  pagePermissions,
  pages,
  pageVersions,
  projectComponents,
  projectReleases,
  projects,
  spaceMembers,
  spaces,
  sprintIssueHistory,
  sprints,
  stars,
  worklogs,
} from "./schema";
import { dayString, daysAgo, doc, seedNow } from "./seed";
import { SEED_IDS, seedId } from "./seed-ids";

const owner = SEED_IDS.owner;
const member = SEED_IDS.member;
const viewer = SEED_IDS.viewer;
const workspace = SEED_IDS.workspace;
const todo = SEED_IDS.statusTodo;
const doing = SEED_IDS.statusInProgress;
const done = SEED_IDS.statusDone;
const epicType = SEED_IDS.typeEpic;
const storyType = SEED_IDS.typeStory;
const taskType = SEED_IDS.typeTask;
const bugType = SEED_IDS.typeBug;
const subtaskType = SEED_IDS.typeSubtask;

type Priority = "highest" | "high" | "medium" | "low" | "lowest";

/** Sequential fractional ranks for one scope (a0, a1, ...): the app's own ranking, never hand-typed. */
function ranks(count: number): string[] {
  const out: string[] = [];
  let previous: string | null = null;
  for (let index = 0; index < count; index += 1) {
    previous = rankBetween(previous, null);
    out.push(previous);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Rich text builders: the seeded descriptions are user content (English) and must pass
// lib/editor/validate-content.ts, which the seed-profile test checks for every stored document.
// ---------------------------------------------------------------------------------------------

const text = (value: string) => ({ type: "text", text: value });
const para = (value?: string) => ({ type: "paragraph", ...(value ? { content: [text(value)] } : {}) });
const richDoc = (...content: unknown[]) => ({ type: "doc", content });
const panel = (kind: "info" | "note" | "success" | "warning" | "error", value: string) => ({
  type: "panel",
  attrs: { kind },
  content: [para(value)],
});
const taskList = (items: [string, boolean][]) => ({
  type: "taskList",
  content: items.map(([label, checked]) => ({ type: "taskItem", attrs: { checked }, content: [para(label)] })),
});
const table = (rows: string[][]) => ({
  type: "table",
  content: rows.map((cells, rowIndex) => ({
    type: "tableRow",
    content: cells.map((cell) => ({
      type: rowIndex === 0 ? "tableHeader" : "tableCell",
      attrs: { colspan: 1, rowspan: 1, colwidth: null },
      content: [para(cell)],
    })),
  })),
});
const linkEmbed = (url: string, title: string, description: string) => ({
  type: "linkEmbed",
  attrs: { url, title, description, image: null },
});

// ---------------------------------------------------------------------------------------------

type DemoIssue = {
  number: number;
  title: string;
  typeId: string;
  statusId: string;
  priority?: Priority;
  assigneeId?: string | null;
  reporterId?: string;
  estimate?: string | null;
  parentNumber?: number | null;
  sprintKey?: string | null;
  /** Release name from DemoProject.releases; omitted issues are unreleased. */
  releaseName?: string | null;
  description?: Record<string, unknown>;
  labels?: string[];
  createdDaysAgo: number;
  updatedDaysAgo?: number;
  startDaysAgo?: number | null;
  dueInDays?: number | null;
};

type DemoProject = {
  key: string;
  name: string;
  description: string;
  leadId: string;
  labels: { name: string; color: string }[];
  releases: { name: string; state: "planned" | "active" | "released"; startDays: number | null; releaseDays: number }[];
  components: { name: string; leadId: string | null }[];
  issues: DemoIssue[];
};

/** Id of one demo issue, shared by every row that points at it. */
const issueKey = (projectKey: string, number: number) => `${projectKey}-${number}`;
const issueId = (projectKey: string, number: number) => seedId(issueKey(projectKey, number));

/**
 * Inserts one project and everything that hangs off it: releases, components, labels,
 * issues with their ranks, labels, checklists and watchers. Returns the newly inserted
 * issue ids so activity rows can be added only once (they have generated ids).
 */
async function seedProjectShell(project: DemoProject): Promise<void> {
  const projectId = seedId(`project:${project.key}`);
  const nextIssueNumber = project.issues.reduce((max, issue) => Math.max(max, issue.number), 0) + 1;
  await db
    .insert(projects)
    .values({
      id: projectId,
      workspaceId: workspace,
      key: project.key,
      name: project.name,
      description: project.description,
      leadId: project.leadId,
      nextIssueNumber,
    })
    .onConflictDoNothing();

  for (const release of project.releases) {
    await db
      .insert(projectReleases)
      .values({
        id: seedId(`${project.key}:release:${release.name}`),
        projectId,
        name: release.name,
        state: release.state,
        startDate: release.startDays === null ? null : dayString(release.startDays),
        releaseDate: dayString(release.releaseDays),
      })
      .onConflictDoNothing();
  }
  for (const component of project.components) {
    await db
      .insert(projectComponents)
      .values({ id: seedId(`${project.key}:component:${component.name}`), projectId, name: component.name, leadId: component.leadId })
      .onConflictDoNothing();
  }
  for (const label of project.labels) {
    await db
      .insert(labels)
      .values({ id: seedId(`${project.key}:label:${label.name}`), projectId, name: label.name, color: label.color })
      .onConflictDoNothing();
  }
}

/** Issues go in after the shell and the sprint rows: they reference both. */
async function seedProjectIssues(project: DemoProject): Promise<string[]> {
  const projectId = seedId(`project:${project.key}`);
  const issueRanks = ranks(project.issues.length);
  // One rank list per project: the backlog and the board both order by it.
  const inserted = await db
    .insert(issues)
    .values(
      project.issues.map((issue, index) => ({
        id: issueId(project.key, issue.number),
        projectId,
        number: issue.number,
        typeId: issue.typeId,
        title: issue.title,
        descriptionJson: issue.description ?? doc(issue.title),
        descriptionText: issue.title,
        statusId: issue.statusId,
        priority: issue.priority ?? "medium",
        reporterId: issue.reporterId ?? owner,
        assigneeId: issue.assigneeId ?? null,
        parentId: issue.parentNumber ? issueId(project.key, issue.parentNumber) : null,
        sprintId: issue.sprintKey ? seedId(`${project.key}:sprint:${issue.sprintKey}`) : null,
        releaseId: issue.releaseName ? seedId(`${project.key}:release:${issue.releaseName}`) : null,
        estimate: issue.estimate ?? null,
        rank: issueRanks[index],
        startDate: issue.startDaysAgo === null || issue.startDaysAgo === undefined ? null : dayString(-issue.startDaysAgo),
        dueDate: issue.dueInDays === null || issue.dueInDays === undefined ? null : dayString(issue.dueInDays),
        createdAt: daysAgo(issue.createdDaysAgo),
        updatedAt: daysAgo(issue.updatedDaysAgo ?? Math.min(issue.createdDaysAgo, 1)),
      })),
    )
    .onConflictDoNothing()
    .returning({ id: issues.id });

  for (const issue of project.issues) {
    for (const labelName of issue.labels ?? []) {
      await db
        .insert(issueLabels)
        .values({ issueId: issueId(project.key, issue.number), labelId: seedId(`${project.key}:label:${labelName}`) })
        .onConflictDoNothing();
    }
  }
  return inserted.map((row) => row.id);
}

type DemoSprint = {
  name: string;
  goal: string;
  state: "planned" | "active" | "completed";
  startDays: number;
  endDays: number;
  startedDaysAgo?: number;
  completedDaysAgo?: number;
  issues: { number: number; outcome?: "completed" | "incomplete_to_backlog" | "incomplete_to_sprint" | "removed" }[];
};

/** Sprint rows first: issues reference their sprint, so these run before the issues are inserted. */
async function seedSprintRows(projectKey: string, list: DemoSprint[]) {
  for (const sprint of list) {
    await db
      .insert(sprints)
      .values({
        id: seedId(`${projectKey}:sprint:${sprint.name}`),
        projectId: seedId(`project:${projectKey}`),
        name: sprint.name,
        goal: sprint.goal,
        state: sprint.state,
        startDate: dayString(sprint.startDays),
        endDate: dayString(sprint.endDays),
        startedAt: sprint.startedDaysAgo === undefined ? null : daysAgo(sprint.startedDaysAgo),
        completedAt: sprint.completedDaysAgo === undefined ? null : daysAgo(sprint.completedDaysAgo),
      })
      .onConflictDoNothing();
  }
}

/** One history row per issue and sprint: open for issues still in a sprint, closed with an outcome once it completes. */
async function seedSprintHistory(projectKey: string, list: DemoSprint[]) {
  for (const sprint of list) {
    const open = sprint.state !== "completed";
    for (const issue of sprint.issues) {
      await db
        .insert(sprintIssueHistory)
        .values({
          id: seedId(`${projectKey}:sprint-history:${sprint.name}:${issue.number}`),
          sprintId: seedId(`${projectKey}:sprint:${sprint.name}`),
          issueId: issueId(projectKey, issue.number),
          addedAt: daysAgo(sprint.startedDaysAgo ?? Math.max(sprint.startDays, 1)),
          removedAt: open ? null : daysAgo(sprint.completedDaysAgo ?? 1),
          outcome: open ? null : (issue.outcome ?? "completed"),
        })
        .onConflictDoNothing();
    }
  }
}

/** A thread (root + reply) on one issue, with reactions, paged like a real comment. */
async function seedCommentThreads(
  projectKey: string,
  threads: { number: number; root: string; reply?: string; rootAuthorId?: string; replyAuthorId?: string; reaction?: string }[],
) {
  for (const [index, thread] of threads.entries()) {
    const rootId = seedId(`${projectKey}:comment:${thread.number}:${index}`);
    await db
      .insert(comments)
      .values({
        id: rootId,
        issueId: issueId(projectKey, thread.number),
        authorId: thread.rootAuthorId ?? member,
        bodyJson: doc(thread.root),
        bodyText: thread.root,
        createdAt: daysAgo(2),
      })
      .onConflictDoNothing();
    if (thread.reaction) {
      await db.insert(commentReactions).values({ commentId: rootId, userId: owner, emoji: thread.reaction }).onConflictDoNothing();
    }
    if (!thread.reply) continue;
    await db
      .insert(comments)
      .values({
        id: seedId(`${projectKey}:comment:${thread.number}:${index}:reply`),
        issueId: issueId(projectKey, thread.number),
        parentCommentId: rootId,
        authorId: thread.replyAuthorId ?? owner,
        bodyJson: doc(thread.reply),
        bodyText: thread.reply,
        createdAt: daysAgo(1),
      })
      .onConflictDoNothing();
  }
}

async function seedChecklists(projectKey: string, lists: { number: number; items: [string, boolean][] }[]) {
  for (const list of lists) {
    const itemRanks = ranks(list.items.length);
    for (const [index, [label, checked]] of list.items.entries()) {
      await db
        .insert(issueChecklistItems)
        .values({
          id: seedId(`${projectKey}:checklist:${list.number}:${index}`),
          issueId: issueId(projectKey, list.number),
          label,
          done: checked,
          rank: itemRanks[index],
        })
        .onConflictDoNothing();
    }
  }
}

async function seedWorklogs(
  projectKey: string,
  entries: { number: number; userId: string; minutes: number; daysAgo: number; comment: string }[],
) {
  for (const [index, entry] of entries.entries()) {
    await db
      .insert(worklogs)
      .values({
        id: seedId(`${projectKey}:worklog:${entry.number}:${index}`),
        issueId: issueId(projectKey, entry.number),
        userId: entry.userId,
        minutes: entry.minutes,
        startedOn: dayString(-entry.daysAgo),
        comment: entry.comment,
      })
      .onConflictDoNothing();
  }
}

/** The ACME storefront: two epics, an active sprint with history, completed sprints and activity. */
async function seedAcme(): Promise<string[]> {
  const key = "ACME";
  const project: DemoProject = {
    key,
    name: "Acme Storefront",
    description: "Customer-facing storefront: catalog, cart and checkout.",
    leadId: member,
    labels: [
      { name: "frontend", color: "blue" },
      { name: "payment", color: "green" },
      { name: "regression", color: "red" },
      { name: "needs-design", color: "purple" },
    ],
    releases: [
      { name: "v2.4 Checkout", state: "active", startDays: -21, releaseDays: 14 },
      { name: "v2.5 Holiday", state: "planned", startDays: 14, releaseDays: 45 },
    ],
    components: [
      { name: "Checkout", leadId: member },
      { name: "Catalog", leadId: owner },
    ],
    issues: [
      {
        number: 1,
        title: "Checkout redesign",
        releaseName: "v2.4 Checkout",
        typeId: epicType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        estimate: "21.0",
        createdDaysAgo: 40,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("success", "Goal: one-page checkout with saved cards and clearer totals."),
          para("Tracks the checkout work for the v2.4 release."),
        ),
      },
      {
        number: 2,
        title: "Catalog performance",
        typeId: epicType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        createdDaysAgo: 35,
        updatedDaysAgo: 3,
      },
      {
        number: 3,
        title: "One-page checkout",
        releaseName: "v2.4 Checkout",
        typeId: storyType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        parentNumber: 1,
        estimate: "5.0",
        sprintKey: "Checkout hardening",
        labels: ["frontend"],
        createdDaysAgo: 18,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "Merge the address, shipping and payment steps into one page."),
          table([
            ["Step", "Today", "After"],
            ["Address", "Separate page", "Inline"],
            ["Payment", "Separate page", "Inline"],
          ]),
          taskList([
            ["Keep the existing validation messages", true],
            ["Mobile layout at 390px", false],
            ["Update the e2e checkout flow", false],
          ]),
        ),
      },
      {
        number: 4,
        title: "Saved cards in checkout",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 1,
        estimate: "3.0",
        sprintKey: "Checkout hardening",
        labels: ["payment"],
        createdDaysAgo: 15,
        updatedDaysAgo: 2,
      },
      {
        number: 5,
        title: "Checkout address validation",
        typeId: taskType,
        statusId: done,
        priority: "medium",
        assigneeId: member,
        parentNumber: 1,
        estimate: "2.0",
        sprintKey: "Checkout hardening",
        createdDaysAgo: 14,
        updatedDaysAgo: 4,
      },
      {
        number: 6,
        title: "Cart totals off by a cent",
        typeId: bugType,
        statusId: doing,
        priority: "highest",
        assigneeId: owner,
        estimate: "1.0",
        sprintKey: "Checkout hardening",
        labels: ["regression", "payment"],
        dueInDays: -2,
        createdDaysAgo: 12,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("warning", "Rounding happens per line item, so the tax total drifts by one cent."),
          para("Repro: add two items priced 0.99 and one at 1.01, then open the cart."),
          linkEmbed("https://example.com/acme/rounding", "Money rounding notes", "How the storefront rounds line totals and tax."),
        ),
      },
      {
        number: 7,
        title: "Order confirmation email",
        typeId: storyType,
        statusId: todo,
        priority: "high",
        assigneeId: viewer,
        estimate: "2.0",
        sprintKey: "Checkout hardening",
        labels: ["frontend"],
        createdDaysAgo: 11,
        updatedDaysAgo: 2,
      },
      {
        number: 8,
        title: "Guest checkout",
        typeId: storyType,
        statusId: todo,
        priority: "high",
        assigneeId: member,
        estimate: "8.0",
        sprintKey: "Catalog polish",
        createdDaysAgo: 30,
        updatedDaysAgo: 3,
      },
      {
        number: 9,
        title: "Apple Pay button",
        typeId: taskType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        estimate: "3.0",
        sprintKey: "Catalog polish",
        labels: ["payment"],
        createdDaysAgo: 28,
        updatedDaysAgo: 5,
      },
      {
        number: 10,
        title: "Coupon codes",
        typeId: storyType,
        statusId: done,
        priority: "medium",
        assigneeId: member,
        estimate: "3.0",
        createdDaysAgo: 33,
        updatedDaysAgo: 19,
        sprintKey: "Checkout foundations",
      },
      {
        number: 11,
        title: "Shipping estimate widget",
        typeId: taskType,
        statusId: done,
        priority: "low",
        assigneeId: viewer,
        estimate: "2.0",
        createdDaysAgo: 32,
        updatedDaysAgo: 20,
        sprintKey: "Checkout foundations",
      },
      {
        number: 12,
        title: "Tax rounding on refunds",
        typeId: bugType,
        statusId: done,
        priority: "high",
        assigneeId: owner,
        estimate: "2.0",
        createdDaysAgo: 48,
        updatedDaysAgo: 45,
        sprintKey: "Storefront alpha",
      },
      {
        number: 13,
        title: "Search filters slow on large catalogs",
        typeId: bugType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        parentNumber: 2,
        estimate: "3.0",
        sprintKey: "Checkout hardening",
        dueInDays: 3,
        createdDaysAgo: 20,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("note", "The facet query scans the whole catalog table; measured 1.8s on 200k rows."),
          table([
            ["Rows", "Before", "Target"],
            ["50k", "420ms", "< 100ms"],
            ["200k", "1.8s", "< 200ms"],
          ]),
        ),
      },
      {
        number: 14,
        title: "Product images lazy-load",
        typeId: taskType,
        statusId: todo,
        priority: "low",
        assigneeId: owner,
        parentNumber: 2,
        estimate: "1.0",
        createdDaysAgo: 16,
        updatedDaysAgo: 6,
      },
      {
        number: 15,
        title: "Catalog pagination",
        typeId: storyType,
        statusId: done,
        priority: "medium",
        assigneeId: member,
        parentNumber: 2,
        estimate: "2.0",
        createdDaysAgo: 46,
        updatedDaysAgo: 45,
        sprintKey: "Storefront alpha",
      },
      {
        number: 16,
        title: "Facet counts",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: viewer,
        parentNumber: 2,
        estimate: "3.0",
        sprintKey: "Catalog polish",
        createdDaysAgo: 25,
        updatedDaysAgo: 4,
      },
      {
        number: 17,
        title: "Inventory sync job",
        typeId: taskType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        estimate: "5.0",
        startDaysAgo: 6,
        dueInDays: 5,
        createdDaysAgo: 21,
        updatedDaysAgo: 1,
      },
      {
        number: 18,
        title: "Duplicate SKU validation",
        typeId: bugType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        createdDaysAgo: 9,
        updatedDaysAgo: 2,
      },
      {
        number: 19,
        title: "Write release notes v2.4",
        typeId: taskType,
        statusId: todo,
        priority: "low",
        assigneeId: viewer,
        estimate: "1.0",
        createdDaysAgo: 7,
        updatedDaysAgo: 7,
      },
      {
        number: 20,
        title: "Checkout telemetry",
        releaseName: "v2.4 Checkout",
        typeId: taskType,
        statusId: done,
        priority: "medium",
        assigneeId: owner,
        estimate: "2.0",
        createdDaysAgo: 26,
        updatedDaysAgo: 10,
      },
      {
        number: 21,
        title: "Mobile cart drawer",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        estimate: "3.0",
        labels: ["frontend", "needs-design"],
        createdDaysAgo: 5,
        updatedDaysAgo: 5,
      },
      {
        number: 22,
        title: "Extract payment step",
        typeId: subtaskType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 3,
        estimate: "1.0",
        createdDaysAgo: 10,
        updatedDaysAgo: 3,
      },
    ],
  };

  const sprintDefs: DemoSprint[] = [
    {
      name: "Storefront alpha",
      goal: "First shippable storefront",
      state: "completed",
      startDays: -61,
      endDays: -47,
      startedDaysAgo: 61,
      completedDaysAgo: 47,
      issues: [
        { number: 12, outcome: "completed" },
        { number: 15, outcome: "completed" },
      ],
    },
    {
      name: "Checkout foundations",
      goal: "Payment and totals building blocks",
      state: "completed",
      startDays: -47,
      endDays: -33,
      startedDaysAgo: 47,
      completedDaysAgo: 33,
      issues: [
        { number: 10, outcome: "completed" },
        { number: 11, outcome: "completed" },
        { number: 7, outcome: "incomplete_to_backlog" },
      ],
    },
    {
      name: "Checkout hardening",
      goal: "Make the checkout flow trustworthy",
      state: "active",
      startDays: -5,
      endDays: 9,
      startedDaysAgo: 5,
      issues: [{ number: 3 }, { number: 4 }, { number: 5 }, { number: 6 }, { number: 7 }, { number: 13 }],
    },
    {
      name: "Catalog polish",
      goal: "Faster catalog browsing",
      state: "planned",
      startDays: 9,
      endDays: 23,
      issues: [{ number: 8 }, { number: 9 }, { number: 16 }],
    },
  ];
  // Issues reference their sprint, so sprint rows go in first; history needs the issues.
  await seedProjectShell(project);
  await seedSprintRows(key, sprintDefs);
  const inserted = await seedProjectIssues(project);
  await seedSprintHistory(key, sprintDefs);

  await seedCommentThreads(key, [
    {
      number: 6,
      root: "I can reproduce this on the cart page - the tax line rounds down.",
      reply: "Nice catch. The fix is in the totals helper, I'll take it.",
      reaction: "👀",
    },
    { number: 3, root: "The mobile layout is still two columns at 390px.", rootAuthorId: viewer, reaction: "👍" },
    { number: 13, root: "Profiled it: the facet query is the bottleneck.", reply: "Index on (catalog_id, facet) should fix it." },
  ]);

  await seedChecklists(key, [
    {
      number: 3,
      items: [
        ["Address and payment on one page", true],
        ["Keyboard order is sensible", false],
        ["Error messages keep the field", true],
      ],
    },
    {
      number: 6,
      items: [
        ["Add a failing cart fixture", true],
        ["Round once, at the end", false],
      ],
    },
  ]);

  await seedWorklogs(key, [
    { number: 3, userId: member, minutes: 300, daysAgo: 2, comment: "Checkout layout" },
    { number: 3, userId: member, minutes: 120, daysAgo: 1, comment: "Review fixes" },
    { number: 6, userId: owner, minutes: 90, daysAgo: 1, comment: "Reproduced and traced the rounding" },
    { number: 13, userId: member, minutes: 240, daysAgo: 3, comment: "Profiling the facet query" },
    { number: 17, userId: member, minutes: 180, daysAgo: 1, comment: "Inventory sync retries" },
  ]);

  await db
    .insert(issueLinks)
    .values([
      {
        id: seedId(`${key}:link:6-blocks-3`),
        sourceIssueId: issueId(key, 6),
        targetIssueId: issueId(key, 3),
        type: "blocks",
        createdBy: owner,
      },
      {
        // `relates` is stored in canonical order: source id before target id.
        id: seedId(`${key}:link:2-relates-13`),
        sourceIssueId: issueId(key, 2),
        targetIssueId: issueId(key, 13),
        type: "relates",
        createdBy: member,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(issueWatchers)
    .values([
      { issueId: issueId(key, 6), userId: member, reason: "manual" },
      { issueId: issueId(key, 6), userId: viewer, reason: "mentioned" },
      { issueId: issueId(key, 3), userId: owner, reason: "assignee" },
    ])
    .onConflictDoNothing();

  logger.info({ project: key, issues: inserted.length }, "Demo project seeded");
  return inserted;
}

/** The mobile app: one epic with children, an active sprint, a completed one and a couple of bug reports. */
async function seedMob(): Promise<string[]> {
  const key = "MOB";
  const project: DemoProject = {
    key,
    name: "Mobile App",
    description: "iOS and Android client for the storefront.",
    leadId: owner,
    labels: [
      { name: "ios", color: "blue" },
      { name: "android", color: "green" },
    ],
    releases: [{ name: "v3.0 Store", state: "active", startDays: -14, releaseDays: 21 }],
    components: [{ name: "Sync", leadId: member }],
    issues: [
      {
        number: 1,
        title: "Mobile 3.0",
        typeId: epicType,
        statusId: doing,
        priority: "high",
        assigneeId: owner,
        estimate: "13.0",
        createdDaysAgo: 30,
        updatedDaysAgo: 1,
      },
      {
        number: 2,
        title: "Offline issue list",
        typeId: storyType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        parentNumber: 1,
        estimate: "5.0",
        sprintKey: "Mobile 3.0",
        labels: ["ios", "android"],
        createdDaysAgo: 16,
        updatedDaysAgo: 1,
      },
      {
        number: 3,
        title: "Push notification deep links",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 1,
        estimate: "3.0",
        sprintKey: "Mobile 3.0",
        labels: ["android"],
        createdDaysAgo: 14,
        updatedDaysAgo: 2,
      },
      {
        number: 4,
        title: "Crash on cold start",
        typeId: bugType,
        statusId: doing,
        priority: "highest",
        assigneeId: owner,
        parentNumber: 1,
        estimate: "2.0",
        sprintKey: "Mobile 3.0",
        labels: ["ios"],
        dueInDays: -1,
        createdDaysAgo: 10,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("error", "Crash on launch when the last workspace was archived."),
          para("Stack trace points at the workspace cache read."),
        ),
      },
      {
        number: 5,
        title: "Biometric sign-in",
        typeId: taskType,
        statusId: done,
        priority: "medium",
        assigneeId: member,
        estimate: "2.0",
        sprintKey: "Mobile 3.0",
        createdDaysAgo: 12,
        updatedDaysAgo: 4,
      },
      {
        number: 6,
        title: "Compact issue list",
        typeId: storyType,
        statusId: todo,
        priority: "low",
        assigneeId: viewer,
        estimate: "3.0",
        sprintKey: "Mobile 3.1",
        createdDaysAgo: 9,
        updatedDaysAgo: 3,
      },
      {
        number: 7,
        title: "Tablet layout",
        typeId: taskType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        estimate: "2.0",
        sprintKey: "Mobile 3.1",
        createdDaysAgo: 8,
        updatedDaysAgo: 2,
      },
      {
        number: 8,
        title: "Attachment preview",
        typeId: storyType,
        statusId: done,
        priority: "medium",
        assigneeId: member,
        estimate: "3.0",
        sprintKey: "Mobile 2.9",
        createdDaysAgo: 38,
        updatedDaysAgo: 20,
      },
      {
        number: 9,
        title: "Swipe actions on the board",
        typeId: taskType,
        statusId: done,
        priority: "low",
        assigneeId: owner,
        estimate: "1.0",
        sprintKey: "Mobile 2.9",
        createdDaysAgo: 36,
        updatedDaysAgo: 21,
      },
      {
        number: 10,
        title: "Calendar widget",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        createdDaysAgo: 7,
        updatedDaysAgo: 1,
      },
      {
        number: 11,
        title: "Japanese keyboard fixes",
        typeId: bugType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        dueInDays: 4,
        createdDaysAgo: 6,
        updatedDaysAgo: 1,
      },
      {
        number: 12,
        title: "Reduce app size",
        typeId: taskType,
        statusId: doing,
        priority: "low",
        assigneeId: member,
        estimate: "3.0",
        startDaysAgo: 3,
        createdDaysAgo: 5,
        updatedDaysAgo: 1,
      },
      {
        number: 13,
        title: "Settings page rewrite",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: viewer,
        estimate: "5.0",
        createdDaysAgo: 4,
        updatedDaysAgo: 4,
      },
      {
        number: 14,
        title: "Validate email input",
        typeId: subtaskType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 4,
        estimate: "0.5",
        createdDaysAgo: 3,
        updatedDaysAgo: 3,
      },
    ],
  };
  const sprintDefs: DemoSprint[] = [
    {
      name: "Mobile 2.9",
      goal: "Store release",
      state: "completed",
      startDays: -49,
      endDays: -35,
      startedDaysAgo: 49,
      completedDaysAgo: 35,
      issues: [
        { number: 8, outcome: "completed" },
        { number: 9, outcome: "completed" },
      ],
    },
    {
      name: "Mobile 3.0",
      goal: "Offline first",
      state: "active",
      startDays: -4,
      endDays: 10,
      startedDaysAgo: 4,
      issues: [{ number: 2 }, { number: 3 }, { number: 4 }, { number: 5 }],
    },
    {
      name: "Mobile 3.1",
      goal: "Tablet and polish",
      state: "planned",
      startDays: 10,
      endDays: 24,
      issues: [{ number: 6 }, { number: 7 }],
    },
  ];
  await seedProjectShell(project);
  await seedSprintRows(key, sprintDefs);
  const inserted = await seedProjectIssues(project);
  await seedSprintHistory(key, sprintDefs);

  await seedCommentThreads(key, [
    {
      number: 4,
      root: "Also happens on Android 14 when the cache is empty.",
      reply: "Reproduced, fixing in the cache loader.",
      reaction: "🚀",
    },
    { number: 2, root: "Should this queue writes while offline?", rootAuthorId: viewer },
  ]);
  await seedWorklogs(key, [
    { number: 2, userId: member, minutes: 240, daysAgo: 1, comment: "Offline queue" },
    { number: 4, userId: owner, minutes: 60, daysAgo: 1, comment: "Stack trace" },
  ]);

  logger.info({ project: key, issues: inserted.length }, "Demo project seeded");
  return inserted;
}

/**
 * The ENG wiki space: a small page tree where every page has a version, one
 * restricted page, labels, page links with their backlinks, and macros in the
 * root content - the shape the redesigned wiki renders.
 */
async function seedEngWiki(): Promise<void> {
  const spaceId = seedId("space:ENG");
  await db
    .insert(spaces)
    .values({
      id: spaceId,
      workspaceId: workspace,
      // The handbook documents ACME, so it shows up in that project's Docs group.
      projectId: seedId("project:ACME"),
      key: "ENG",
      name: "Engineering Handbook",
      description: "How we build and run the storefront.",
      createdBy: owner,
    })
    .onConflictDoNothing();
  await db.insert(spaceMembers).values({ spaceId, userId: member, access: "edit" }).onConflictDoNothing();

  const rootTitle = "Engineering handbook";
  const tree = [
    {
      title: rootTitle,
      parent: null as string | null,
      text: "Start here: conventions, runbooks and on-call notes.",
      labels: ["handbook", "onboarding"],
    },
    {
      title: "Conventions",
      parent: rootTitle,
      text: "Branches are short, commits are conventional, docs change with the code.",
      labels: ["conventions"],
    },
    { title: "Runbooks", parent: rootTitle, text: "Checkout on-call: read the dashboard, then the payment runbook.", labels: ["on-call"] },
    { title: "Weekly sync agenda", parent: rootTitle, text: "Standing agenda for the checkout weekly.", labels: [] },
    { title: "On-call rotation", parent: rootTitle, text: "Restricted to the on-call members.", labels: [], restricted: true },
  ];
  const pageIdOf = (title: string) => seedId(`page:ENG:${title}`);
  const childRanks = ranks(tree.length - 1);
  for (const [index, item] of tree.entries()) {
    const id = pageIdOf(item.title);
    await db
      .insert(pages)
      .values({
        id,
        spaceId,
        parentId: item.parent ? pageIdOf(item.parent) : null,
        title: item.title,
        rank: item.parent ? childRanks[index - 1] : rankBetween(null, null),
        contentText: item.text,
        inheritSpaceAccess: !item.restricted,
        createdBy: owner,
      })
      .onConflictDoNothing();
    if (item.labels.length > 0) {
      await db
        .insert(pageLabels)
        .values(item.labels.map((label) => ({ pageId: id, label })))
        .onConflictDoNothing();
    }
    if (item.restricted) {
      await db.insert(pagePermissions).values({ pageId: id, userId: member, access: "view" }).onConflictDoNothing();
    }
  }

  // The root has two versions; every other page gets its first, so none opens empty.
  const rootId = pageIdOf(rootTitle);
  const rootContent = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Start here: conventions, runbooks and on-call notes." }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Conventions" }] },
      { type: "paragraph", content: [{ type: "text", text: "Branches are short, commits are conventional, docs change with the code." }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "See also " },
          { type: "pageLink", attrs: { pageId: pageIdOf("Conventions") } },
          { type: "text", text: " for the details." },
        ],
      },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "On this page" }] },
      { type: "tocMacro" },
      { type: "childPagesMacro" },
    ],
  };
  const versions = [
    { number: 1, contentJson: doc("Start here: conventions and runbooks.") },
    { number: 2, contentJson: rootContent },
  ];
  for (const version of versions) {
    await db
      .insert(pageVersions)
      .values({
        id: seedId(`page-version:ENG:${version.number}`),
        pageId: rootId,
        versionNumber: version.number,
        title: rootTitle,
        contentJson: version.contentJson,
        authorId: version.number === 1 ? owner : member,
        createdAt: daysAgo(30 - version.number * 10),
      })
      .onConflictDoNothing();
  }
  const latestVersionId = seedId(`page-version:ENG:${versions.length}`);
  await db
    .update(pages)
    .set({ currentVersionId: latestVersionId, contentText: "Start here: conventions, runbooks and on-call notes." })
    .where(eq(pages.id, rootId));
  // A starred page for the owner, so the wiki home's starred section shows both kinds.
  await db.insert(stars).values({ userId: owner, targetType: "page", targetId: rootId }).onConflictDoNothing();

  // The root's page link makes Conventions list it under Linked from.
  await db
    .insert(pageBacklinks)
    .values({ sourcePageId: rootId, targetPageId: pageIdOf("Conventions") })
    .onConflictDoNothing();

  for (const item of tree.filter((entry) => entry.parent !== null)) {
    const id = pageIdOf(item.title);
    const versionId = seedId(`page-version:ENG:${item.title}:1`);
    await db
      .insert(pageVersions)
      .values({ id: versionId, pageId: id, versionNumber: 1, title: item.title, contentJson: doc(item.text), authorId: owner })
      .onConflictDoNothing();
    await db.update(pages).set({ currentVersionId: versionId }).where(eq(pages.id, id));
  }

  await db
    .insert(pageComments)
    .values({
      id: seedId("page-comment:ENG:root"),
      pageId: rootId,
      authorId: member,
      bodyJson: doc("Worth adding the incident channel here."),
      bodyText: "Worth adding the incident channel here.",
    })
    .onConflictDoNothing();

  await db
    .insert(pageIssueRefs)
    .values({ pageId: rootId, issueId: issueId("ACME", 3) })
    .onConflictDoNothing();
}

/** The ACME weekly: an agenda page from the handbook, two attendees and two action items. */
async function seedAcmeMeeting(): Promise<void> {
  const meetingId = seedId("meeting:ACME:weekly");
  const agendaPageId = seedId("page:ENG:Weekly sync agenda");
  await db
    .insert(meetings)
    .values({
      id: meetingId,
      workspaceId: workspace,
      projectId: seedId("project:ACME"),
      agendaPageId,
      title: "Checkout weekly",
      meetingDate: seedNow().toISOString().slice(0, 10),
      outcomes: "One-page checkout stays in the sprint; the rounding bug blocks it.",
      createdBy: owner,
    })
    .onConflictDoNothing();
  await db
    .insert(meetingAttendees)
    .values([
      { meetingId, userId: owner },
      { meetingId, userId: member },
    ])
    .onConflictDoNothing();
  const itemRanks = ranks(2);
  await db
    .insert(meetingActionItems)
    .values([
      { id: seedId("meeting-item:ACME:1"), meetingId, label: "Fix the cart rounding bug", rank: itemRanks[0], assigneeId: owner },
      { id: seedId("meeting-item:ACME:2"), meetingId, label: "Write v2.4 release notes", rank: itemRanks[1], assigneeId: viewer },
    ])
    .onConflictDoNothing();
}

/**
 * Activity on the demo projects. Events have generated ids, so they are written only
 * for issues this run inserted - a second seed adds none and the feed never doubles.
 * Payloads copy the shapes the app writes (lib/issues/update.ts, worklogs.ts).
 */
async function seedActivity(insertedIssueIds: string[]): Promise<void> {
  const fresh = new Set(insertedIssueIds);
  const events = [
    {
      issueId: issueId("ACME", 6),
      actorId: owner,
      type: "status_changed" as const,
      payload: { field: "status", from: "todo", to: "in_progress", fromCategory: "todo", toCategory: "doing" },
      createdAt: daysAgo(6),
    },
    {
      issueId: issueId("ACME", 3),
      actorId: member,
      type: "status_changed" as const,
      payload: { field: "status", from: "in_progress", to: "todo", fromCategory: "doing", toCategory: "todo" },
      createdAt: daysAgo(4),
    },
    {
      issueId: issueId("ACME", 13),
      actorId: owner,
      type: "field_changed" as const,
      payload: { field: "assigneeId", from: null, to: member },
      createdAt: daysAgo(3),
    },
    {
      issueId: issueId("ACME", 6),
      actorId: owner,
      type: "worklog_added" as const,
      payload: { worklogId: seedId("ACME:worklog:6:2"), minutes: 90, startedOn: dayString(-1) },
      createdAt: daysAgo(1),
    },
    {
      issueId: issueId("MOB", 4),
      actorId: owner,
      type: "status_changed" as const,
      payload: { field: "status", from: "todo", to: "in_progress", fromCategory: "todo", toCategory: "doing" },
      createdAt: daysAgo(2),
    },
  ].filter((event) => fresh.has(event.issueId));
  if (events.length > 0) await db.insert(issueEvents).values(events);

  await db
    .insert(notifications)
    .values([
      {
        id: seedId("notification:ACME:assigned"),
        userId: member,
        actorId: owner,
        workspaceId: workspace,
        type: "assigned",
        issueId: issueId("ACME", 6),
        payload: { issueKey: "ACME-6" },
      },
      {
        id: seedId("notification:ACME:mentioned"),
        userId: owner,
        actorId: member,
        workspaceId: workspace,
        type: "mentioned",
        issueId: issueId("ACME", 3),
        payload: { issueKey: "ACME-3" },
      },
      {
        id: seedId("notification:MOB:commented"),
        userId: member,
        actorId: owner,
        workspaceId: workspace,
        type: "commented",
        issueId: issueId("MOB", 4),
        payload: { issueKey: "MOB-4" },
      },
    ])
    .onConflictDoNothing();
}

export async function seedDemoData(): Promise<void> {
  const acme = await seedAcme();
  const mob = await seedMob();
  await seedEngWiki();
  await seedAcmeMeeting();
  await seedActivity([...acme, ...mob]);
  logger.info("Seed complete (demo)");
}
