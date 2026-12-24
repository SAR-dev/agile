import { eq, inArray } from "drizzle-orm";
import { logger } from "../lib/logger";
import { rankBetween } from "../lib/rank";
import { db } from "./index";
import {
  commentReactions,
  comments,
  labels,
  meetingActionItems,
  meetingAttendees,
  meetings,
  notifications,
  pageBacklinks,
  pageComments,
  pageLabels,
  pagePermissions,
  pages,
  pageTemplates,
  pageTicketRefs,
  pageVersions,
  projectComponents,
  projectReleases,
  projects,
  spaceMembers,
  spaces,
  sprints,
  sprintTicketHistory,
  stars,
  ticketChecklistItems,
  ticketEvents,
  ticketLabels,
  ticketLinks,
  tickets,
  ticketWatchers,
  users,
  worklogs,
  workspaces,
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
// The MASS demo: one workspace, four projects (LifeKarte, Altair/AltairPOS, Fomalhaut, Kikuchat),
// a handbook wiki and a weekly meeting. The story and every ticket are specified in
// docs/demo-scenarios/ - keep both in sync.
// ---------------------------------------------------------------------------------------------

type DemoTicket = {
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
  /** Release name from DemoProject.releases; omitted tickets are unreleased. */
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
  tickets: DemoTicket[];
};

/** Id of one demo ticket, shared by every row that points at it. */
const ticketKey = (projectKey: string, number: number) => `${projectKey}-${number}`;
const ticketId = (projectKey: string, number: number) => seedId(ticketKey(projectKey, number));

/**
 * Inserts one project and everything that hangs off it: releases, components, labels,
 * tickets with their ranks, labels, checklists and watchers. Returns the newly inserted
 * ticket ids so activity rows can be added only once (they have generated ids).
 */
async function seedProjectShell(project: DemoProject): Promise<void> {
  const projectId = seedId(`project:${project.key}`);
  const nextTicketNumber = project.tickets.reduce((max, ticket) => Math.max(max, ticket.number), 0) + 1;
  await db
    .insert(projects)
    .values({
      id: projectId,
      workspaceId: workspace,
      key: project.key,
      name: project.name,
      description: project.description,
      leadId: project.leadId,
      nextTicketNumber,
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

/** Tickets go in after the shell and the sprint rows: they reference both. */
async function seedProjectTickets(project: DemoProject): Promise<string[]> {
  const projectId = seedId(`project:${project.key}`);
  const ticketRanks = ranks(project.tickets.length);
  // One rank list per project: the backlog and the board both order by it.
  const inserted = await db
    .insert(tickets)
    .values(
      project.tickets.map((ticket, index) => ({
        id: ticketId(project.key, ticket.number),
        projectId,
        number: ticket.number,
        typeId: ticket.typeId,
        title: ticket.title,
        descriptionJson: ticket.description ?? doc(ticket.title),
        descriptionText: ticket.title,
        statusId: ticket.statusId,
        priority: ticket.priority ?? "medium",
        reporterId: ticket.reporterId ?? owner,
        assigneeId: ticket.assigneeId ?? null,
        parentId: ticket.parentNumber ? ticketId(project.key, ticket.parentNumber) : null,
        sprintId: ticket.sprintKey ? seedId(`${project.key}:sprint:${ticket.sprintKey}`) : null,
        releaseId: ticket.releaseName ? seedId(`${project.key}:release:${ticket.releaseName}`) : null,
        estimate: ticket.estimate ?? null,
        rank: ticketRanks[index],
        startDate: ticket.startDaysAgo === null || ticket.startDaysAgo === undefined ? null : dayString(-ticket.startDaysAgo),
        dueDate: ticket.dueInDays === null || ticket.dueInDays === undefined ? null : dayString(ticket.dueInDays),
        createdAt: daysAgo(ticket.createdDaysAgo),
        updatedAt: daysAgo(ticket.updatedDaysAgo ?? Math.min(ticket.createdDaysAgo, 1)),
      })),
    )
    .onConflictDoNothing()
    .returning({ id: tickets.id });

  for (const ticket of project.tickets) {
    for (const labelName of ticket.labels ?? []) {
      await db
        .insert(ticketLabels)
        .values({ ticketId: ticketId(project.key, ticket.number), labelId: seedId(`${project.key}:label:${labelName}`) })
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
  tickets: { number: number; outcome?: "completed" | "incomplete_to_backlog" | "incomplete_to_sprint" | "removed" }[];
};

/** Sprint rows first: tickets reference their sprint, so these run before the tickets are inserted. */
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

/** One history row per ticket and sprint: open for tickets still in a sprint, closed with an outcome once it completes. */
async function seedSprintHistory(projectKey: string, list: DemoSprint[]) {
  for (const sprint of list) {
    const open = sprint.state !== "completed";
    for (const ticket of sprint.tickets) {
      await db
        .insert(sprintTicketHistory)
        .values({
          id: seedId(`${projectKey}:sprint-history:${sprint.name}:${ticket.number}`),
          sprintId: seedId(`${projectKey}:sprint:${sprint.name}`),
          ticketId: ticketId(projectKey, ticket.number),
          addedAt: daysAgo(sprint.startedDaysAgo ?? Math.max(sprint.startDays, 1)),
          removedAt: open ? null : daysAgo(sprint.completedDaysAgo ?? 1),
          outcome: open ? null : (ticket.outcome ?? "completed"),
        })
        .onConflictDoNothing();
    }
  }
}

/** A thread (root + reply) on one ticket, with reactions, paged like a real comment. */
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
        ticketId: ticketId(projectKey, thread.number),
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
        ticketId: ticketId(projectKey, thread.number),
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
        .insert(ticketChecklistItems)
        .values({
          id: seedId(`${projectKey}:checklist:${list.number}:${index}`),
          ticketId: ticketId(projectKey, list.number),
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
        ticketId: ticketId(projectKey, entry.number),
        userId: entry.userId,
        minutes: entry.minutes,
        startedOn: dayString(-entry.daysAgo),
        comment: entry.comment,
      })
      .onConflictDoNothing();
  }
}

/** LifeKarte: the salon storefront - CloudSign onboarding, DGFT + Sagawa COD payments, member loyalty. */
async function seedLifeKarte(): Promise<string[]> {
  const key = "LK";
  const project: DemoProject = {
    key,
    name: "LifeKarte",
    description: "Online storefront where partner salons sell cosmetics, hair care and beauty products to their members.",
    leadId: owner,
    labels: [
      { name: "onboarding", color: "blue" },
      { name: "payment", color: "green" },
      { name: "member", color: "purple" },
      { name: "entity-change", color: "red" },
      { name: "notation", color: "teal" },
      { name: "regression", color: "amber" },
    ],
    releases: [
      { name: "v2.4 Onboarding", state: "active", startDays: -21, releaseDays: 14 },
      { name: "v2.5 Loyalty", state: "planned", startDays: 14, releaseDays: 45 },
    ],
    components: [
      { name: "Storefront", leadId: owner },
      { name: "Payments", leadId: member },
    ],
    tickets: [
      {
        number: 1,
        title: "Salon onboarding revamp",
        releaseName: "v2.4 Onboarding",
        typeId: epicType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        estimate: "21.0",
        createdDaysAgo: 40,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("success", "Goal: a salon can take its first order within two days of signing."),
          table([
            ["Step", "Before", "Now"],
            ["Estimate + contract", "CloudSign, manual follow-up", "CloudSign e-sign, auto-activate"],
            ["Setup", "5 manual steps", "2 guided steps"],
            ["First listing", "Next business day", "Same day"],
          ]),
          para("Tracks the v2.4 Onboarding release."),
        ),
      },
      {
        number: 2,
        title: "Payments and settlements",
        typeId: epicType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        estimate: "13.0",
        createdDaysAgo: 35,
        updatedDaysAgo: 3,
        description: richDoc(
          panel(
            "info",
            "DGFT online payments and Sagawa cash on delivery must settle cleanly — every yen a member pays has to match the settlement we receive.",
          ),
        ),
      },
      {
        number: 3,
        title: "CloudSign contract signing flow",
        releaseName: "v2.4 Onboarding",
        typeId: storyType,
        statusId: done,
        priority: "medium",
        assigneeId: member,
        parentNumber: 1,
        estimate: "5.0",
        sprintKey: "Contract flow",
        labels: ["onboarding"],
        createdDaysAgo: 46,
        updatedDaysAgo: 33,
        description: richDoc(
          panel(
            "info",
            "The salon reviews the estimate and contract application, signs in CloudSign, and the account activates automatically.",
          ),
          table([
            ["Step", "Actor"],
            ["Estimate review", "Salon admin"],
            ["Contract application", "Salon admin"],
            ["Signature captured", "CloudSign webhook"],
            ["Activation", "Ops automation"],
          ]),
          taskList([
            ["Webhook retry on 5xx", true],
            ["Idempotent activation (duplicate webhooks)", true],
            ["Notify ops when a signing fails", false],
          ]),
        ),
      },
      {
        number: 4,
        title: "Estimate and contract application form",
        releaseName: "v2.4 Onboarding",
        typeId: storyType,
        statusId: done,
        priority: "medium",
        assigneeId: owner,
        parentNumber: 1,
        estimate: "3.0",
        sprintKey: "Contract flow",
        labels: ["onboarding"],
        createdDaysAgo: 45,
        updatedDaysAgo: 34,
        description: richDoc(
          panel(
            "note",
            "One form carries the estimate line items and the contract application; the numbers shown at signing must be the numbers billed.",
          ),
          para("Tax is shown per line item; the total is recomputed server-side."),
        ),
      },
      {
        number: 5,
        title: "Contract stuck in 'agreed' state when the estimate changes",
        typeId: bugType,
        statusId: doing,
        priority: "highest",
        assigneeId: owner,
        reporterId: viewer,
        parentNumber: 1,
        estimate: "2.0",
        sprintKey: "Core fixes",
        labels: ["onboarding", "regression"],
        dueInDays: -2,
        createdDaysAgo: 20,
        updatedDaysAgo: 1,
        description: richDoc(
          panel(
            "error",
            "If the estimate changes after the salon has signed, the contract stays 'agreed' but the signed copy is the old estimate.",
          ),
          para(
            "Repro: 1. The salon signs estimate v1 via CloudSign. 2. Ops edits the estimate. 3. The contract state remains agreed; the portal shows estimate v2 while the signed PDF is v1.",
          ),
          para(
            "Expected: the contract returns to draft (or the salon is asked to re-sign) whenever the signed estimate no longer matches.",
          ),
          linkEmbed("https://example.test/webhooks/cloudsign", "CloudSign webhook log", "Signing v1 accepted, estimate lock not checked."),
        ),
      },
      {
        number: 6,
        title: "佐川代引き (Sagawa COD) orders",
        typeId: storyType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        parentNumber: 2,
        estimate: "5.0",
        sprintKey: "Core fixes",
        labels: ["payment"],
        createdDaysAgo: 18,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "Members can pay on delivery via Sagawa. A COD fee of ¥330 is added per order."),
          table([
            ["Carrier", "COD", "COD fee"],
            ["Sagawa", "Yes", "¥330"],
            ["Yamato", "No", "—"],
          ]),
          taskList([
            ["COD flag on the order", true],
            ["COD total shown in cart and checkout", true],
            ["Settlement import from the Sagawa feed", false],
          ]),
        ),
      },
      {
        number: 7,
        title: "COD settlement off by rounding on multi-item orders",
        typeId: bugType,
        statusId: doing,
        priority: "highest",
        assigneeId: owner,
        reporterId: member,
        parentNumber: 2,
        estimate: "2.0",
        sprintKey: "Core fixes",
        labels: ["payment", "regression"],
        dueInDays: -2,
        createdDaysAgo: 12,
        updatedDaysAgo: 1,
        description: richDoc(
          panel(
            "warning",
            "Tax is rounded per line item, so the COD total we show differs from the Sagawa settlement by 1–2 yen on multi-item orders.",
          ),
          para("Repro: order of two ¥990 items and one ¥1,010 item, COD selected — checkout total ¥3,025, Sagawa settlement ¥3,024."),
          table([
            ["Item", "Price", "Tax (rounded)"],
            ["Shampoo", "¥990", "¥81"],
            ["Conditioner", "¥990", "¥81"],
            ["Hair mask", "¥1,010", "¥92"],
          ]),
          linkEmbed("https://example.test/notes/cod-rounding", "COD rounding notes", "Why per-line rounding drifted from the settlement."),
        ),
      },
      {
        number: 8,
        title: "DGFT suspension flow",
        typeId: taskType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 2,
        estimate: "2.0",
        sprintKey: "Core fixes",
        labels: ["payment"],
        createdDaysAgo: 10,
        updatedDaysAgo: 2,
        description: richDoc(
          panel(
            "note",
            "A salon can suspend DGFT (online payments) while keeping COD available; members should see a clear message at checkout.",
          ),
          taskList([
            ["Block new DGFT charges", false],
            ["Refund or reverse in-flight charges", false],
            ["Notify ops on suspension", false],
          ]),
        ),
      },
      {
        number: 9,
        title: "DGFT cancellation edge cases",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        parentNumber: 2,
        estimate: "3.0",
        sprintKey: "Core fixes",
        labels: ["payment"],
        createdDaysAgo: 10,
        updatedDaysAgo: 3,
        description: richDoc(
          panel(
            "note",
            "Cancellation, unlike suspension, is final. In-flight refunds and member balances must be verified before it completes.",
          ),
          para("Open question: do points earned on a cancelled payment's order survive? (LK-12)"),
        ),
      },
      {
        number: 10,
        title: "Member management and loyalty",
        releaseName: "v2.5 Loyalty",
        typeId: epicType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        estimate: "8.0",
        createdDaysAgo: 28,
        updatedDaysAgo: 4,
        description: richDoc(
          panel("info", "Members, purchase history, points and coupons — the reason a member keeps buying from their salon."),
        ),
      },
      {
        number: 11,
        title: "Member purchase history",
        releaseName: "v2.5 Loyalty",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 10,
        estimate: "5.0",
        sprintKey: "Loyalty",
        labels: ["member"],
        createdDaysAgo: 15,
        updatedDaysAgo: 3,
        description: richDoc(
          panel("info", "A member can see every past order: status, items, carrier and tracking number."),
          table([
            ["Column", "Source"],
            ["Order number", "LifeKarte"],
            ["Items", "Cart snapshot"],
            ["Payment", "DGFT / COD + settlement date"],
            ["Carrier + tracking", "Fomalhaut handoff"],
          ]),
        ),
      },
      {
        number: 12,
        title: "Points earning on COD orders",
        releaseName: "v2.5 Loyalty",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        parentNumber: 10,
        estimate: "3.0",
        sprintKey: "Loyalty",
        labels: ["member", "payment"],
        createdDaysAgo: 15,
        updatedDaysAgo: 4,
        description: richDoc(
          panel("warning", "Points are only awarded on online payments today; COD orders earn nothing until settlement clears."),
          taskList([
            ["Award points when COD settlement confirms", false],
            ["Per-order points cap", false],
          ]),
        ),
      },
      {
        number: 13,
        title: "Coupon settings per salon",
        releaseName: "v2.5 Loyalty",
        typeId: storyType,
        statusId: todo,
        priority: "low",
        assigneeId: viewer,
        parentNumber: 10,
        estimate: "3.0",
        sprintKey: "Loyalty",
        labels: ["member"],
        createdDaysAgo: 14,
        updatedDaysAgo: 5,
        description: richDoc(
          panel(
            "note",
            "Each salon defines its own point and coupon settings; a corporate parent cannot override its child salons' settings.",
          ),
        ),
      },
      {
        number: 14,
        title: "Entity move A法人 → B法人 (keep the salon code)",
        typeId: storyType,
        statusId: doing,
        priority: "high",
        assigneeId: owner,
        reporterId: viewer,
        estimate: "5.0",
        sprintKey: "Core fixes",
        labels: ["entity-change"],
        createdDaysAgo: 16,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "A salon can move to a new legal entity while keeping its salon code; members and history must follow."),
          table([
            ["Data", "Carries over?"],
            ["Salon code", "Yes"],
            ["Members", "Yes"],
            ["Purchase history", "Yes"],
            ["DGFT contract", "No — re-sign via CloudSign"],
            ["AltairPOS login", "Yes — ALT-7"],
          ]),
        ),
      },
      {
        number: 15,
        title: "Change the 法人親コード / 子コード relationship",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        estimate: "3.0",
        sprintKey: "Core fixes",
        labels: ["entity-change"],
        createdDaysAgo: 9,
        updatedDaysAgo: 2,
        description: richDoc(
          panel(
            "note",
            "Changing which codes are parent and child changes who can operate which salons; AltairPOS visibility follows the new relationship (ALT).",
          ),
        ),
      },
      {
        number: 16,
        title: "特定商取引法表記 on the shopping page",
        releaseName: "v2.5 Loyalty",
        typeId: taskType,
        statusId: todo,
        priority: "low",
        assigneeId: viewer,
        estimate: "1.0",
        sprintKey: "Loyalty",
        labels: ["notation"],
        createdDaysAgo: 8,
        updatedDaysAgo: 6,
        description: richDoc(
          panel(
            "note",
            "The shopping page shows the 特定商取引法に基づく表記: the responsible legal entity, contact, payment methods (incl. 佐川代引き) and delivery conditions.",
          ),
        ),
      },
      {
        number: 17,
        title: "Shopping page notation shows the old legal entity after a transition",
        typeId: bugType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        reporterId: viewer,
        sprintKey: "Core fixes",
        labels: ["notation", "entity-change"],
        dueInDays: 3,
        createdDaysAgo: 6,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("warning", "After an A→B transition the notation can list the old entity for up to 24 hours — the page is cached."),
          para(
            "Repro: move a salon to the new entity, open its shopping page, the notation still names the old entity. Expected: the notation follows the current entity immediately.",
          ),
        ),
      },
      {
        number: 18,
        title: "Sales performance report for salons",
        releaseName: "v2.5 Loyalty",
        typeId: taskType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        estimate: "3.0",
        sprintKey: "Loyalty",
        labels: ["member"],
        createdDaysAgo: 7,
        updatedDaysAgo: 5,
        description: richDoc(panel("note", "A salon sees monthly sales by product category: cosmetics, hair care, beauty.")),
      },
    ],
  };

  const sprintDefs: DemoSprint[] = [
    {
      name: "Contract flow",
      goal: "Salons sign and start selling",
      state: "completed",
      startDays: -47,
      endDays: -33,
      startedDaysAgo: 47,
      completedDaysAgo: 33,
      tickets: [
        { number: 3, outcome: "completed" },
        { number: 4, outcome: "completed" },
      ],
    },
    {
      name: "Core fixes",
      goal: "Payment reliability and entity transitions",
      state: "active",
      startDays: -5,
      endDays: 9,
      startedDaysAgo: 5,
      tickets: [{ number: 5 }, { number: 6 }, { number: 7 }, { number: 8 }, { number: 9 }, { number: 14 }, { number: 15 }, { number: 17 }],
    },
    {
      name: "Loyalty",
      goal: "Members keep buying",
      state: "planned",
      startDays: 9,
      endDays: 23,
      tickets: [{ number: 11 }, { number: 12 }, { number: 13 }, { number: 16 }, { number: 18 }],
    },
  ];
  // Tickets reference their sprint, so sprint rows go in first; history needs the tickets.
  await seedProjectShell(project);
  await seedSprintRows(key, sprintDefs);
  const inserted = await seedProjectTickets(project);
  await seedSprintHistory(key, sprintDefs);

  await seedCommentThreads(key, [
    {
      number: 5,
      root: "Reproduced on the staging salon — the signed PDF is v1, the portal shows v2.",
      rootAuthorId: viewer,
      reaction: "👀",
      reply: "The webhook marks the contract agreed before the estimate lock is checked. Adding a version check on the webhook path.",
      replyAuthorId: owner,
    },
    {
      number: 7,
      root: "Repro'd: 990×2 + 1010 with COD. Checkout shows 3,025, the Sagawa feed settles 3,024.",
      rootAuthorId: member,
      reaction: "👍",
      reply: "Rounding happens per line item in the cart; it should round once, at the total. Fixing in the settlement mapper.",
      replyAuthorId: owner,
    },
    { number: 6, root: "Sagawa's feed includes the COD fee per order — confirming it matches our ¥330 exactly.", rootAuthorId: owner },
    {
      number: 14,
      root: "Do members follow the salon automatically, or do they re-register?",
      rootAuthorId: viewer,
      reply: "They follow. Only the DGFT contract needs re-signing (LK-14 table).",
      replyAuthorId: member,
    },
  ]);

  await seedChecklists(key, [
    {
      number: 3,
      items: [
        ["Estimate review step", true],
        ["CloudSign webhook retry", true],
        ["Idempotent activation", true],
        ["Notify ops on signing failure", false],
      ],
    },
    {
      number: 6,
      items: [
        ["COD flag on the order", true],
        ["COD total in cart", true],
        ["Settlement import from the Sagawa feed", false],
      ],
    },
  ]);

  await seedWorklogs(key, [
    { number: 5, userId: owner, minutes: 150, daysAgo: 1, comment: "Tracing the contract state machine" },
    { number: 7, userId: owner, minutes: 180, daysAgo: 1, comment: "Reproducing the COD rounding" },
    { number: 6, userId: member, minutes: 240, daysAgo: 2, comment: "Mapping the Sagawa settlement feed" },
    { number: 14, userId: owner, minutes: 120, daysAgo: 3, comment: "Auditing what carries over" },
  ]);

  await db
    .insert(ticketLinks)
    .values([
      {
        // `relates` is stored in canonical order: source id before target id.
        id: seedId(`${key}:link:7-relates-12`),
        sourceTicketId: [ticketId(key, 7), ticketId(key, 12)].sort()[0],
        targetTicketId: [ticketId(key, 7), ticketId(key, 12)].sort()[1],
        type: "relates",
        createdBy: member,
      },
      {
        id: seedId(`${key}:link:14-relates-17`),
        sourceTicketId: [ticketId(key, 14), ticketId(key, 17)].sort()[0],
        targetTicketId: [ticketId(key, 14), ticketId(key, 17)].sort()[1],
        type: "relates",
        createdBy: owner,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(ticketWatchers)
    .values([
      { ticketId: ticketId(key, 5), userId: member, reason: "manual" },
      { ticketId: ticketId(key, 5), userId: viewer, reason: "mentioned" },
      { ticketId: ticketId(key, 7), userId: member, reason: "manual" },
    ])
    .onConflictDoNothing();

  logger.info({ project: key, tickets: inserted.length }, "Demo project seeded");
  return inserted;
}

/** Altair/AltairPOS: chain salons see LifeKarte sales across their linked salons from one login. */
async function seedAltair(): Promise<string[]> {
  const key = "ALT";
  const project: DemoProject = {
    key,
    name: "Altair / AltairPOS",
    description: "Sales visibility for corporate-parent salon chains: parent codes see all linked salons, child codes see their own.",
    leadId: owner,
    labels: [
      { name: "pos", color: "blue" },
      { name: "sales", color: "green" },
      { name: "access", color: "purple" },
      { name: "transition", color: "red" },
      { name: "notation", color: "teal" },
      { name: "regression", color: "amber" },
    ],
    releases: [{ name: "AltairPOS 2.0", state: "active", startDays: -14, releaseDays: 21 }],
    components: [
      { name: "Sales sync", leadId: member },
      { name: "Access", leadId: owner },
    ],
    tickets: [
      {
        number: 1,
        title: "AltairPOS sales visibility",
        typeId: epicType,
        statusId: doing,
        priority: "high",
        assigneeId: owner,
        estimate: "13.0",
        createdDaysAgo: 45,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "A chain sees LifeKarte sales across its whole salon network from one login."),
          table([
            ["Login", "Sees"],
            ["法人親コード (parent code)", "All linked salons"],
            ["子コード (child code)", "Own salon only"],
          ]),
        ),
      },
      {
        number: 2,
        title: "Parent code sees all linked salon sales",
        typeId: storyType,
        statusId: done,
        priority: "high",
        assigneeId: owner,
        estimate: "5.0",
        sprintKey: "Sales visibility",
        labels: ["sales", "pos"],
        createdDaysAgo: 48,
        updatedDaysAgo: 34,
        description: richDoc(
          panel("info", "Salon A is parent of B and C: logging in with A shows A+B+C sales, with a per-salon breakdown."),
          taskList([
            ["Join on 法人親コード", true],
            ["Per-salon breakdown", true],
            ["Drill down to an individual order", false],
          ]),
        ),
      },
      {
        number: 3,
        title: "Child code can see sibling salon sales",
        typeId: bugType,
        statusId: doing,
        priority: "highest",
        assigneeId: owner,
        reporterId: viewer,
        estimate: "2.0",
        sprintKey: "Access control",
        labels: ["access", "pos"],
        dueInDays: -1,
        createdDaysAgo: 9,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("error", "A child code's sales breakdown is missing its child-code filter — it shows sibling salons' sales."),
          para("Repro: 1. Log in as child code B. 2. Open Sales → Breakdown. 3. Rows for A and C appear. Expected: B only."),
          linkEmbed("https://example.test/notes/altair-access", "Access review notes", "Where the child-code filter is missing."),
        ),
      },
      {
        number: 4,
        title: "Sales sync from LifeKarte",
        typeId: storyType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        estimate: "5.0",
        sprintKey: "Access control",
        labels: ["sales"],
        createdDaysAgo: 12,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("note", "Sales arrive in 15-minute batches from LifeKarte; COD orders sync when their settlement clears."),
          table([
            ["Source", "Sync"],
            ["DGFT online orders", "15-minute batch"],
            ["COD orders", "On Sagawa settlement"],
          ]),
          para("Cross-project: the same feed area Fomalhaut's Yamato gap hits (FOM-7 / ALT-5)."),
        ),
      },
      {
        number: 5,
        title: "Yamato-shipped orders missing from the sales sync",
        typeId: bugType,
        statusId: todo,
        priority: "high",
        assigneeId: member,
        reporterId: member,
        estimate: "2.0",
        sprintKey: "Access control",
        labels: ["sales", "regression"],
        createdDaysAgo: 7,
        updatedDaysAgo: 2,
        description: richDoc(
          panel("warning", "The LifeKarte feed field for Yamato shipments changed; the sync silently drops those orders."),
          para("Repro: place a Yamato-shipped order in LifeKarte, wait one sync cycle, the order is absent from AltairPOS."),
          para("Cross-project: same Yamato breakage family as FOM-7, filed on both sides."),
        ),
      },
      {
        number: 6,
        title: "Entity transition support",
        typeId: epicType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        estimate: "8.0",
        createdDaysAgo: 25,
        updatedDaysAgo: 4,
        description: richDoc(
          panel("info", "AltairPOS logins and registrations carry over when a salon changes entity or goes independent."),
          para("Pairs with LK-14 (the LifeKarte side of the move)."),
        ),
      },
      {
        number: 7,
        title: "Carry over AltairPOS login on entity transition",
        typeId: storyType,
        statusId: doing,
        priority: "medium",
        assigneeId: owner,
        parentNumber: 6,
        estimate: "3.0",
        sprintKey: "Access control",
        labels: ["transition"],
        createdDaysAgo: 10,
        updatedDaysAgo: 1,
        description: richDoc(
          panel(
            "note",
            "After an A→B legal-entity move, the salon's existing AltairPOS login must keep working under the new entity; the salon code is unchanged.",
          ),
          table([
            ["Item", "Behavior"],
            ["Login", "Carries over"],
            ["Registration info", "Carries over"],
            ["法人親コード/子コード relationship", "Re-verified after the move"],
          ]),
        ),
      },
      {
        number: 8,
        title: "Registration carry-over on independence",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 6,
        estimate: "3.0",
        sprintKey: "Transition and settings",
        labels: ["transition"],
        createdDaysAgo: 6,
        updatedDaysAgo: 4,
        description: richDoc(
          panel(
            "note",
            "When a child salon goes independent (leaves the parent), its registration carries over and its visibility narrows to its own salon.",
          ),
        ),
      },
      {
        number: 9,
        title: "Edit 特定商取引法表記 from AltairPOS settings",
        typeId: storyType,
        statusId: todo,
        priority: "low",
        assigneeId: viewer,
        estimate: "2.0",
        sprintKey: "Transition and settings",
        labels: ["notation", "pos"],
        createdDaysAgo: 5,
        updatedDaysAgo: 3,
        description: richDoc(
          panel(
            "note",
            "Salons edit the 特定商取引法に基づく表記 from AltairPOS settings; changes must reach the LifeKarte shopping page (LK-16/LK-17) without the 24-hour cache lag.",
          ),
        ),
      },
      {
        number: 10,
        title: "Dashboard: sales by salon and carrier",
        typeId: storyType,
        statusId: done,
        priority: "medium",
        assigneeId: member,
        estimate: "3.0",
        sprintKey: "Sales visibility",
        labels: ["sales"],
        createdDaysAgo: 44,
        updatedDaysAgo: 33,
        description: richDoc(
          panel("info", "One screen: revenue per salon, split by online (DGFT) and 佐川代引き, and by carrier (Sagawa / Yamato)."),
          table([
            ["Row", "Columns"],
            ["Per salon", "Online, COD, total, carrier mix"],
          ]),
        ),
      },
    ],
  };

  const sprintDefs: DemoSprint[] = [
    {
      name: "Sales visibility",
      goal: "Chains see their network's sales",
      state: "completed",
      startDays: -49,
      endDays: -35,
      startedDaysAgo: 49,
      completedDaysAgo: 35,
      tickets: [
        { number: 2, outcome: "completed" },
        { number: 10, outcome: "completed" },
      ],
    },
    {
      name: "Access control",
      goal: "Each code sees exactly its own salons",
      state: "active",
      startDays: -4,
      endDays: 10,
      startedDaysAgo: 4,
      tickets: [{ number: 3 }, { number: 4 }, { number: 5 }, { number: 7 }],
    },
    {
      name: "Transition and settings",
      goal: "Entity moves and the notation settings",
      state: "planned",
      startDays: 10,
      endDays: 24,
      tickets: [{ number: 8 }, { number: 9 }],
    },
  ];
  await seedProjectShell(project);
  await seedSprintRows(key, sprintDefs);
  const inserted = await seedProjectTickets(project);
  await seedSprintHistory(key, sprintDefs);

  await seedCommentThreads(key, [
    {
      number: 3,
      root: "Logged in as child B on staging — A's and C's rows are in the breakdown. This is a data leak, elevating to highest.",
      rootAuthorId: viewer,
      reaction: "👀",
      reply:
        "Confirmed: the breakdown query joins the salon tree but only applies the parent filter. Fix scopes it to the logged-in code's own subtree.",
      replyAuthorId: owner,
    },
    {
      number: 5,
      root: "The feed renamed the carrier field for Yamato rows; we key on the old name. Dropped rows, not corrupted rows — safe to backfill.",
      rootAuthorId: member,
    },
    { number: 7, root: "Waiting on the LK-14 move script before I can test carry-over end to end.", rootAuthorId: owner },
  ]);

  await seedChecklists(key, [
    {
      number: 2,
      items: [
        ["Join on 法人親コード", true],
        ["Per-salon breakdown", true],
        ["Drill down to an individual order", false],
      ],
    },
  ]);

  await seedWorklogs(key, [
    { number: 3, userId: owner, minutes: 120, daysAgo: 1, comment: "Fixing the breakdown scoping" },
    { number: 4, userId: member, minutes: 200, daysAgo: 2, comment: "Sync batch hardening" },
    { number: 7, userId: owner, minutes: 90, daysAgo: 4, comment: "Mapping login carry-over" },
  ]);

  await db
    .insert(ticketWatchers)
    .values([
      { ticketId: ticketId(key, 3), userId: member, reason: "manual" },
      { ticketId: ticketId(key, 3), userId: viewer, reason: "mentioned" },
    ])
    .onConflictDoNothing();

  logger.info({ project: key, tickets: inserted.length }, "Demo project seeded");
  return inserted;
}

/** Fomalhaut: the Kikuya Bisyodo warehouse - LifeKarte order import, picking, packing, stock. */
async function seedFomalhaut(): Promise<string[]> {
  const key = "FOM";
  const project: DemoProject = {
    key,
    name: "Fomalhaut",
    description: "Warehouse management for the Kikuya Bisyodo warehouse: LifeKarte order import, picking, packing, receiving and stock.",
    leadId: member,
    labels: [
      { name: "orders", color: "blue" },
      { name: "picking", color: "green" },
      { name: "packing", color: "amber" },
      { name: "stock", color: "purple" },
      { name: "regression", color: "teal" },
    ],
    releases: [{ name: "Fomalhaut 3.0", state: "active", startDays: -21, releaseDays: 14 }],
    components: [
      { name: "Fulfillment", leadId: member },
      { name: "Stock", leadId: owner },
    ],
    tickets: [
      {
        number: 1,
        title: "Order fulfillment from LifeKarte",
        typeId: epicType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        estimate: "13.0",
        createdDaysAgo: 38,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "Every LifeKarte order becomes one warehouse job: import → pick → pack → hand off to Sagawa or Yamato."),
          table([
            ["Stage", "Owner on shift"],
            ["Import", "Night batch"],
            ["Picking", "Day shift, by zone"],
            ["Packing", "Day shift"],
            ["Hand-off", "Carrier pickup times"],
          ]),
        ),
      },
      {
        number: 2,
        title: "Import orders from LifeKarte",
        typeId: storyType,
        statusId: done,
        priority: "high",
        assigneeId: member,
        parentNumber: 1,
        estimate: "5.0",
        sprintKey: "Order import",
        labels: ["orders"],
        createdDaysAgo: 39,
        updatedDaysAgo: 25,
        description: richDoc(
          panel(
            "info",
            "Orders are pulled from LifeKarte in a night batch; the import is idempotent — re-running it never creates duplicates.",
          ),
          table([
            ["LifeKarte field", "Fomalhaut field"],
            ["Order number", "Order ref"],
            ["Items + quantities", "Pick lines"],
            ["Payment (DGFT / 佐川代引き)", "COD flag"],
            ["Carrier preference", "Carrier"],
          ]),
          taskList([
            ["Map LifeKarte fields", true],
            ["Idempotent re-import", true],
            ["Import log visible to ops", false],
          ]),
        ),
      },
      {
        number: 3,
        title: "Re-import duplicates partially-paid COD orders",
        typeId: bugType,
        statusId: doing,
        priority: "highest",
        assigneeId: owner,
        reporterId: viewer,
        parentNumber: 1,
        estimate: "2.0",
        sprintKey: "Picking and packing",
        labels: ["orders", "regression"],
        dueInDays: -3,
        createdDaysAgo: 11,
        updatedDaysAgo: 1,
        description: richDoc(
          panel(
            "error",
            "A COD order that paid in two parts gets a new LifeKarte order number on the second payment — the import sees it as a new order and duplicates the pick.",
          ),
          para(
            "Repro: 1. A member splits a COD payment. 2. LifeKarte tickets order #2 for the remainder. 3. The night import creates a second warehouse job; the same box is picked twice.",
          ),
          para("Expected: dedupe on the LifeKarte reservation id, not the order number."),
        ),
      },
      {
        number: 4,
        title: "Picking lists grouped by zone",
        typeId: storyType,
        statusId: doing,
        priority: "medium",
        assigneeId: member,
        parentNumber: 1,
        estimate: "3.0",
        sprintKey: "Picking and packing",
        labels: ["picking"],
        createdDaysAgo: 9,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "One picker walks one zone; lists are grouped so nobody crosses the aisle twice."),
          table([
            ["Zone", "Stocks"],
            ["A", "Cosmetics"],
            ["B", "Hair care"],
            ["C", "Beauty devices"],
            ["D", "Returns / hold"],
          ]),
        ),
      },
      {
        number: 5,
        title: "Scan-based pick verification",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 1,
        estimate: "5.0",
        sprintKey: "Picking and packing",
        labels: ["picking"],
        createdDaysAgo: 8,
        updatedDaysAgo: 3,
        description: richDoc(
          panel("note", "The scanner confirms item + bin at every pick; a mismatch blocks the pick instead of ending up in the box."),
          taskList([
            ["Scan item barcode", false],
            ["Scan bin location", false],
            ["Block pick on mismatch", false],
          ]),
        ),
      },
      {
        number: 6,
        title: "Packing: Sagawa / Yamato carrier selection",
        typeId: storyType,
        statusId: doing,
        priority: "high",
        assigneeId: member,
        parentNumber: 1,
        estimate: "3.0",
        sprintKey: "Picking and packing",
        labels: ["packing", "orders"],
        createdDaysAgo: 7,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "Packing prints the carrier label; the rules below decide the carrier."),
          table([
            ["Rule", "Carrier"],
            ["佐川代引き (COD) orders", "Sagawa — default (LK-6)"],
            ["Salon requests Yamato", "Yamato"],
            ["Both available", "Cheapest service level"],
          ]),
          para("Cross-project: the COD default mirrors LK-6's fee table."),
        ),
      },
      {
        number: 7,
        title: "Yamato label print cuts off the tracking number",
        typeId: bugType,
        statusId: doing,
        priority: "high",
        assigneeId: owner,
        parentNumber: 1,
        estimate: "2.0",
        sprintKey: "Picking and packing",
        labels: ["packing", "regression"],
        dueInDays: 2,
        createdDaysAgo: 6,
        updatedDaysAgo: 1,
        description: richDoc(
          panel(
            "warning",
            "The Yamato label template wraps the tracking number onto a second line that the printer clips — and the same broken Yamato branch omits the tracking field from the ship-out record. The sales side is missing Yamato rows too (ALT-5); the Yamato integration broke in two places.",
          ),
          para("Repro: pack a Yamato order, the printed label ends mid-number; the ship-out record has an empty tracking field."),
        ),
      },
      {
        number: 8,
        title: "Stock management",
        typeId: epicType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        estimate: "8.0",
        createdDaysAgo: 22,
        updatedDaysAgo: 4,
        description: richDoc(
          panel("info", "Know what is on the shelf, when it expires, and when to reorder — cosmetics have short shelf lives."),
        ),
      },
      {
        number: 9,
        title: "Stock levels and reorder thresholds",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: owner,
        parentNumber: 8,
        estimate: "3.0",
        sprintKey: "Stock control",
        labels: ["stock"],
        createdDaysAgo: 5,
        updatedDaysAgo: 4,
        description: richDoc(panel("note", "Low-stock flags per SKU; cosmetics reorder before the shelf empties, not after.")),
      },
      {
        number: 10,
        title: "Stock count discrepancy after returns",
        typeId: bugType,
        statusId: todo,
        priority: "high",
        assigneeId: member,
        reporterId: viewer,
        parentNumber: 8,
        estimate: "3.0",
        sprintKey: "Stock control",
        labels: ["stock", "regression"],
        createdDaysAgo: 5,
        updatedDaysAgo: 3,
        description: richDoc(
          panel(
            "warning",
            "Returned opened cosmetics are logged as 'return received' but not written back to sellable stock — counts drift down week over week.",
          ),
          para("Repro: return a used shampoo, the receiving screen accepts it, stock count unchanged, sellable count unchanged."),
        ),
      },
      {
        number: 11,
        title: "Receiving: match ASN to order",
        typeId: storyType,
        statusId: todo,
        priority: "medium",
        assigneeId: member,
        parentNumber: 8,
        estimate: "5.0",
        sprintKey: "Stock control",
        labels: ["stock"],
        createdDaysAgo: 4,
        updatedDaysAgo: 3,
        description: richDoc(
          panel(
            "info",
            "Supplier deliveries carry an ASN; receiving matches line by line and flags over/short against the purchase order.",
          ),
        ),
      },
      {
        number: 12,
        title: "Cycle counts for beauty products (expiry dates)",
        typeId: storyType,
        statusId: todo,
        priority: "low",
        assigneeId: viewer,
        parentNumber: 8,
        estimate: "3.0",
        sprintKey: "Stock control",
        labels: ["stock"],
        createdDaysAgo: 3,
        updatedDaysAgo: 3,
        description: richDoc(
          panel(
            "note",
            "Monthly cycle counts, FEFO (first-expiry-first-out) for beauty products; expired stock moves to zone D automatically.",
          ),
        ),
      },
    ],
  };

  const sprintDefs: DemoSprint[] = [
    {
      name: "Order import",
      goal: "LifeKarte orders become warehouse jobs",
      state: "completed",
      startDays: -40,
      endDays: -26,
      startedDaysAgo: 40,
      completedDaysAgo: 26,
      tickets: [{ number: 2, outcome: "completed" }],
    },
    {
      name: "Picking and packing",
      goal: "Faster, verifiable fulfillment",
      state: "active",
      startDays: -3,
      endDays: 11,
      startedDaysAgo: 3,
      tickets: [{ number: 3 }, { number: 4 }, { number: 5 }, { number: 6 }, { number: 7 }],
    },
    {
      name: "Stock control",
      goal: "Honest shelves, honest counts",
      state: "planned",
      startDays: 11,
      endDays: 25,
      tickets: [{ number: 9 }, { number: 10 }, { number: 11 }, { number: 12 }],
    },
  ];
  await seedProjectShell(project);
  await seedSprintRows(key, sprintDefs);
  const inserted = await seedProjectTickets(project);
  await seedSprintHistory(key, sprintDefs);

  await seedCommentThreads(key, [
    {
      number: 3,
      root: "The night import created a second job for a split COD order — we picked the same box twice. Elevated to highest.",
      rootAuthorId: viewer,
      reaction: "👀",
      reply:
        "We dedupe on the LifeKarte order number, but partial payments ticket a new number. Keying on the reservation id instead; backfilling the duplicates.",
      replyAuthorId: owner,
    },
    {
      number: 6,
      root: "COD defaults to Sagawa per the LK-6 fee table; Yamato only on salon request. Documented on the packing screen.",
      rootAuthorId: owner,
    },
    {
      number: 7,
      root: "The tracking number wraps and gets clipped. Same Yamato branch also drops tracking from the ship-out record — filed ALT-5 on the sales side.",
      rootAuthorId: member,
      reaction: "👍",
      reply: "One fix covers both symptoms: regenerate the Yamato label from the carrier API response instead of the local template.",
      replyAuthorId: owner,
    },
  ]);

  await seedChecklists(key, [
    {
      number: 2,
      items: [
        ["Map LifeKarte fields", true],
        ["Idempotent re-import", true],
        ["Import log visible to ops", false],
      ],
    },
    {
      number: 5,
      items: [
        ["Scan item barcode", false],
        ["Scan bin location", false],
        ["Block pick on mismatch", false],
      ],
    },
  ]);

  await seedWorklogs(key, [
    { number: 3, userId: owner, minutes: 150, daysAgo: 1, comment: "Tracing the duplicate import" },
    { number: 4, userId: member, minutes: 180, daysAgo: 2, comment: "Zone grouping" },
    { number: 6, userId: member, minutes: 120, daysAgo: 3, comment: "Carrier rule table" },
  ]);

  await db
    .insert(ticketWatchers)
    .values([
      { ticketId: ticketId(key, 3), userId: member, reason: "manual" },
      { ticketId: ticketId(key, 3), userId: viewer, reason: "mentioned" },
      { ticketId: ticketId(key, 7), userId: member, reason: "manual" },
    ])
    .onConflictDoNothing();

  logger.info({ project: key, tickets: inserted.length }, "Demo project seeded");
  return inserted;
}

/** Kikuchat: the internal AI agent - live for all staff, still in development. */
async function seedKikuchat(): Promise<string[]> {
  const key = "KIKU";
  const project: DemoProject = {
    key,
    name: "Kikuchat",
    description:
      "The internal AI agent of Kikuya Bisyodo: staff ask it company questions; answers must be grounded on the company knowledge base.",
    leadId: owner,
    labels: [
      { name: "agent", color: "blue" },
      { name: "knowledge-base", color: "teal" },
      { name: "access", color: "red" },
      { name: "quality", color: "purple" },
      { name: "ja-en", color: "green" },
    ],
    releases: [{ name: "Kikuchat internal GA", state: "active", startDays: -28, releaseDays: 21 }],
    components: [
      { name: "Agent", leadId: owner },
      { name: "Knowledge base", leadId: member },
    ],
    tickets: [
      {
        number: 1,
        title: "Kikuchat rollout",
        typeId: epicType,
        statusId: doing,
        priority: "high",
        assigneeId: owner,
        estimate: "8.0",
        createdDaysAgo: 42,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "Kikuchat is live for all staff; development continues in small sprints. No external access, ever."),
        ),
      },
      {
        number: 5,
        title: "Grounding on the company knowledge base",
        typeId: epicType,
        statusId: doing,
        priority: "medium",
        assigneeId: member,
        estimate: "5.0",
        createdDaysAgo: 30,
        updatedDaysAgo: 2,
        description: richDoc(
          panel("info", "Answers must come from the MASS Handbook and the company knowledge base — not the model's prior knowledge."),
          para("If the handbook doesn't cover it, Kikuchat says so instead of guessing."),
        ),
      },
      {
        number: 2,
        title: "Japanese/English conversation quality",
        typeId: storyType,
        statusId: doing,
        priority: "medium",
        assigneeId: member,
        parentNumber: 1,
        estimate: "5.0",
        sprintKey: "Grounding and quality",
        labels: ["ja-en"],
        createdDaysAgo: 18,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("note", "Staff ask in Japanese and English; Kikuchat answers in the language asked, keeping business terms in Japanese."),
          taskList([
            ["Answer in the language asked", true],
            ["Keep business terms (特定商取引法, 法人親コード) untranslated", false],
            ["Weekly JA/EN eval set", false],
          ]),
        ),
      },
      {
        number: 3,
        title: "Agent answers from the stale knowledge base after a doc update",
        typeId: bugType,
        statusId: doing,
        priority: "high",
        assigneeId: owner,
        reporterId: member,
        parentNumber: 5,
        estimate: "2.0",
        sprintKey: "Grounding and quality",
        labels: ["knowledge-base", "quality"],
        dueInDays: -2,
        createdDaysAgo: 10,
        updatedDaysAgo: 1,
        description: richDoc(
          panel(
            "warning",
            "After a handbook page is updated, Kikuchat keeps answering from the previous version until the nightly reindex — hours of stale answers.",
          ),
          para(
            "Repro: 1. Update 'LifeKarte onboarding (CloudSign)' in the MASS Handbook. 2. Ask Kikuchat about onboarding. 3. It recites the pre-revamp steps. Expected: fresh answers within minutes, or a visible 'last synced' stamp.",
          ),
          linkEmbed(
            "https://example.test/notes/kikuchat-reindex",
            "Reindex schedule",
            "Nightly reindex, why, and the 15-minute batch proposal.",
          ),
        ),
      },
      {
        number: 4,
        title: "Internal-only access control",
        typeId: storyType,
        statusId: done,
        priority: "medium",
        assigneeId: viewer,
        parentNumber: 1,
        estimate: "3.0",
        sprintKey: "Internal pilot",
        labels: ["access"],
        createdDaysAgo: 39,
        updatedDaysAgo: 25,
        description: richDoc(
          panel("success", "Only staff accounts inside the company domain reach Kikuchat; nothing is exposed externally."),
          taskList([
            ["Staff-domain SSO gate", true],
            ["No public endpoint", true],
            ["Audit log of sessions", true],
          ]),
        ),
      },
      {
        number: 6,
        title: "RAG retrieval over handbook pages",
        typeId: storyType,
        statusId: doing,
        priority: "medium",
        assigneeId: member,
        parentNumber: 5,
        estimate: "5.0",
        sprintKey: "Grounding and quality",
        labels: ["knowledge-base"],
        createdDaysAgo: 12,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("info", "Retrieval searches the MASS Handbook pages and cites the page in the answer."),
          table([
            ["Source page", "Answers about"],
            ["LifeKarte onboarding (CloudSign)", "Contracts, estimates"],
            ["Payments and COD", "佐川代引き, DGFT"],
            ["Fomalhaut warehouse runbook", "Picking, packing, carriers"],
            ["Legal entity transitions", "A→B moves, 法人親コード"],
          ]),
        ),
      },
      {
        number: 7,
        title: "Feedback thumbs and weekly quality review",
        typeId: storyType,
        statusId: todo,
        priority: "low",
        assigneeId: viewer,
        parentNumber: 1,
        estimate: "2.0",
        sprintKey: "Rollout polish",
        labels: ["quality"],
        createdDaysAgo: 4,
        updatedDaysAgo: 3,
        description: richDoc(
          panel("note", "Every answer gets 👍/👎; the team reviews the worst 20 of the week every Friday and files follow-ups here."),
        ),
      },
      {
        number: 8,
        title: "Guardrails: customer PII can leak into answers",
        typeId: bugType,
        statusId: doing,
        priority: "high",
        assigneeId: owner,
        reporterId: viewer,
        parentNumber: 1,
        estimate: "3.0",
        sprintKey: "Grounding and quality",
        labels: ["access", "quality"],
        dueInDays: 4,
        createdDaysAgo: 8,
        updatedDaysAgo: 1,
        description: richDoc(
          panel("error", "If a member's email appears in an imported document, Kikuchat can repeat it in an answer."),
          para("Repro: ask about a COD order using a pasted order export; the answer echoes the member's email address."),
          taskList([
            ["PII filter on retrieval", false],
            ["PII filter on generation", false],
            ["Log guardrail hits for review", false],
          ]),
        ),
      },
    ],
  };

  const sprintDefs: DemoSprint[] = [
    {
      name: "Internal pilot",
      goal: "Safe for every staff account",
      state: "completed",
      startDays: -40,
      endDays: -26,
      startedDaysAgo: 40,
      completedDaysAgo: 26,
      tickets: [{ number: 4, outcome: "completed" }],
    },
    {
      name: "Grounding and quality",
      goal: "Answers staff can trust",
      state: "active",
      startDays: -5,
      endDays: 9,
      startedDaysAgo: 5,
      tickets: [{ number: 2 }, { number: 3 }, { number: 6 }, { number: 8 }],
    },
    {
      name: "Rollout polish",
      goal: "Feedback loop and small wins",
      state: "planned",
      startDays: 9,
      endDays: 23,
      tickets: [{ number: 7 }],
    },
  ];
  await seedProjectShell(project);
  await seedSprintRows(key, sprintDefs);
  const inserted = await seedProjectTickets(project);
  await seedSprintHistory(key, sprintDefs);

  await seedCommentThreads(key, [
    {
      number: 3,
      root: "The onboarding page was updated yesterday; Kikuchat still recites the pre-revamp steps. It's the nightly reindex.",
      rootAuthorId: member,
      reaction: "👀",
      reply: "Reindexing on every save is too heavy — going to 15-minute batches and stamping answers with 'last synced'.",
      replyAuthorId: owner,
    },
    {
      number: 8,
      root: "Asked about a COD fee with a pasted order export — it echoed a member's email back. Blocking before the next all-staff push.",
      rootAuthorId: viewer,
      reaction: "👀",
      reply: "Filtering on retrieval first, generation second; the log of hits feeds the Friday review (KIKU-7).",
      replyAuthorId: member,
    },
    { number: 2, root: "The eval set now has 40 JA/EN question pairs from real Friday review feedback.", rootAuthorId: member },
  ]);

  await seedChecklists(key, [
    {
      number: 4,
      items: [
        ["Staff-domain SSO gate", true],
        ["No public endpoint", true],
        ["Audit log of sessions", true],
      ],
    },
  ]);

  await seedWorklogs(key, [
    { number: 3, userId: owner, minutes: 150, daysAgo: 1, comment: "Reindex pipeline batching" },
    { number: 2, userId: member, minutes: 120, daysAgo: 2, comment: "JA/EN eval set" },
  ]);

  await db
    .insert(ticketWatchers)
    .values([
      { ticketId: ticketId(key, 3), userId: member, reason: "manual" },
      { ticketId: ticketId(key, 8), userId: member, reason: "manual" },
      { ticketId: ticketId(key, 8), userId: viewer, reason: "mentioned" },
    ])
    .onConflictDoNothing();

  logger.info({ project: key, tickets: inserted.length }, "Demo project seeded");
  return inserted;
}

/**
 * The MASS Handbook: the wiki space the four projects share, with a restricted Kikuchat
 * status page - the shape the wiki renders (versions, page links, macros, backlinks).
 */
async function seedMassHandbook(): Promise<void> {
  const spaceId = seedId("space:HANDBOOK");
  await db
    .insert(spaces)
    .values({
      id: spaceId,
      workspaceId: workspace,
      // The handbook documents LifeKarte first, so it shows in that project's Docs group.
      projectId: seedId("project:LK"),
      key: "HANDBOOK",
      name: "MASS Handbook",
      description: "How LifeKarte, AltairPOS, Fomalhaut and Kikuchat work together.",
      createdBy: owner,
    })
    .onConflictDoNothing();
  await db
    .insert(spaceMembers)
    .values([
      { spaceId, userId: owner, access: "admin" },
      { spaceId, userId: member, access: "edit" },
    ])
    .onConflictDoNothing();

  const rootTitle = "MASS handbook";
  const tree = [
    {
      title: rootTitle,
      parent: null as string | null,
      text: "Start here: onboarding, payments, entity transitions, the warehouse and Kikuchat.",
      labels: ["handbook"],
    },
    {
      title: "LifeKarte onboarding (CloudSign)",
      parent: rootTitle,
      text: "Estimate + contract application → CloudSign signature → auto-activate.",
      labels: ["lifekarte", "onboarding"],
    },
    {
      title: "Payments and COD",
      parent: rootTitle,
      text: "DGFT online payments and 佐川代引き (Sagawa COD, ¥330/order).",
      labels: ["payments"],
    },
    {
      title: "Legal entity transitions",
      parent: rootTitle,
      text: "A法人 → B法人 keeps the salon code; members and history follow.",
      labels: ["entity-change"],
    },
    {
      title: "特定商取引法表記",
      parent: rootTitle,
      text: "What the shopping page notation must show, and where it is edited.",
      labels: ["notation"],
    },
    {
      title: "AltairPOS guide",
      parent: rootTitle,
      text: "Login with the 法人親コード to see all linked salons' LifeKarte sales.",
      labels: ["altair"],
    },
    {
      title: "Fomalhaut warehouse runbook",
      parent: rootTitle,
      text: "Receiving, picking, packing and stock - shift by shift.",
      labels: ["fomalhaut", "runbook"],
    },
    {
      title: "Kikuchat status",
      parent: rootTitle,
      text: "Live for all staff; what is in progress.",
      labels: ["kikuchat"],
      restricted: true,
    },
  ];
  const pageIdOf = (title: string) => seedId(`page:HANDBOOK:${title}`);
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
      await db
        .insert(pagePermissions)
        .values([
          { pageId: id, userId: owner, access: "view" },
          { pageId: id, userId: member, access: "view" },
        ])
        .onConflictDoNothing();
    }
  }

  // The root has two versions; every other page gets its first, so none opens empty.
  const rootId = pageIdOf(rootTitle);
  const rootContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Start here: onboarding, payments, entity transitions, the warehouse and Kikuchat." }],
      },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Payments" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "See " },
          { type: "pageLink", attrs: { pageId: pageIdOf("Payments and COD") } },
          { type: "text", text: " for 佐川代引き and DGFT." },
        ],
      },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "On this page" }] },
      { type: "tocMacro" },
      { type: "childPagesMacro" },
    ],
  };
  const versions = [
    { number: 1, contentJson: doc("Start here: the MASS handbook.") },
    { number: 2, contentJson: rootContent },
  ];
  for (const version of versions) {
    await db
      .insert(pageVersions)
      .values({
        id: seedId(`page-version:HANDBOOK:root:${version.number}`),
        pageId: rootId,
        versionNumber: version.number,
        title: rootTitle,
        contentJson: version.contentJson,
        authorId: version.number === 1 ? owner : member,
        createdAt: daysAgo(30 - version.number * 10),
      })
      .onConflictDoNothing();
  }
  const latestVersionId = seedId(`page-version:HANDBOOK:root:${versions.length}`);
  await db
    .update(pages)
    .set({
      currentVersionId: latestVersionId,
      contentText: "Start here: onboarding, payments, entity transitions, the warehouse and Kikuchat.",
    })
    .where(eq(pages.id, rootId));
  // A starred page for the owner, so the wiki home's starred section shows both kinds.
  await db.insert(stars).values({ userId: owner, targetType: "page", targetId: rootId }).onConflictDoNothing();

  // The root's page link makes the payments page list it under Linked from.
  await db
    .insert(pageBacklinks)
    .values([
      { sourcePageId: rootId, targetPageId: pageIdOf("Payments and COD") },
      { sourcePageId: rootId, targetPageId: pageIdOf("Fomalhaut warehouse runbook") },
    ])
    .onConflictDoNothing();

  const richPageContent: Record<string, { contentJson: Record<string, unknown>; authorId: string }> = {
    "LifeKarte onboarding (CloudSign)": {
      contentJson: richDoc(
        panel("info", "Estimate + contract application → CloudSign signature → auto-activate."),
        table([
          ["Step", "Actor"],
          ["Estimate review", "Salon admin"],
          ["Contract application", "Salon admin"],
          ["Signature captured", "CloudSign webhook"],
          ["Activation", "Ops automation"],
        ]),
        taskList([
          ["Webhook retry on 5xx", true],
          ["Idempotent activation (duplicate webhooks)", true],
          ["Notify ops when a signing fails", false],
        ]),
        panel("note", "Known ticket: the contract can stay 'agreed' after the estimate changes (LK-5)."),
      ),
      authorId: member,
    },
    "Fomalhaut warehouse runbook": {
      contentJson: richDoc(
        taskList([
          ["Receiving: match ASN to order", false],
          ["Receiving: flag over/short", false],
        ]),
        taskList([
          ["Picking: lists by zone", true],
          ["Picking: scan verification", false],
        ]),
        table([
          ["Packing rule", "Carrier"],
          ["佐川代引き (COD) orders", "Sagawa — default"],
          ["Salon requests Yamato", "Yamato"],
        ]),
        taskList([
          ["Stock: low-stock flags", false],
          ["Stock: FEFO cycle counts", false],
          ["Stock: expired → zone D", false],
        ]),
      ),
      authorId: owner,
    },
    "Kikuchat status": {
      contentJson: richDoc(
        panel("success", "Live for all staff, internal-only."),
        table([
          ["Area", "State"],
          ["JA/EN quality", "In progress"],
          ["KB grounding (15-minute reindex)", "In progress"],
          ["PII guardrails", "In progress"],
          ["Feedback review", "Planned"],
        ]),
      ),
      authorId: owner,
    },
  };
  for (const item of tree.filter((entry) => entry.parent !== null)) {
    const id = pageIdOf(item.title);
    const rich = richPageContent[item.title];
    const contentJson = rich?.contentJson ?? doc(item.text);
    const versionId = seedId(`page-version:HANDBOOK:${item.title}:1`);
    await db
      .insert(pageVersions)
      .values({
        id: versionId,
        pageId: id,
        versionNumber: 1,
        title: item.title,
        contentJson,
        authorId: rich?.authorId ?? owner,
      })
      .onConflictDoNothing();
    await db.update(pages).set({ currentVersionId: versionId }).where(eq(pages.id, id));
  }

  await db
    .insert(pageComments)
    .values({
      id: seedId("page-comment:HANDBOOK:payments"),
      pageId: pageIdOf("Payments and COD"),
      authorId: member,
      bodyJson: doc("COD fee updated to ¥330 after the Sagawa contract renewal."),
      bodyText: "COD fee updated to ¥330 after the Sagawa contract renewal.",
    })
    .onConflictDoNothing();

  await db
    .insert(pageTicketRefs)
    .values([
      { pageId: rootId, ticketId: ticketId("LK", 5) },
      { pageId: pageIdOf("LifeKarte onboarding (CloudSign)"), ticketId: ticketId("LK", 14) },
    ])
    .onConflictDoNothing();
}

/** The MASS weekly: an agenda page from the handbook, two attendees and two action items. */
async function seedMassWeekly(): Promise<void> {
  const meetingId = seedId("meeting:MASS:weekly");
  const agendaPageId = seedId("page:HANDBOOK:MASS handbook");
  await db
    .insert(meetings)
    .values({
      id: meetingId,
      workspaceId: workspace,
      projectId: seedId("project:LK"),
      agendaPageId,
      title: "MASS weekly",
      meetingDate: seedNow().toISOString().slice(0, 10),
      outcomes: "COD settlement drift stays the top fix; the child-code access fix is in review.",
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
      { id: seedId("meeting-item:MASS:1"), meetingId, label: "Trace the COD settlement drift", rank: itemRanks[0], assigneeId: owner },
      { id: seedId("meeting-item:MASS:2"), meetingId, label: "Review the child-code access fix", rank: itemRanks[1], assigneeId: member },
    ])
    .onConflictDoNothing();
}

/**
 * Activity on the demo projects. Events have generated ids, so they are written only
 * for tickets this run inserted - a second seed adds none and the feed never doubles.
 * Payloads copy the shapes the app writes (lib/tickets/update.ts, worklogs.ts).
 */
async function seedActivity(insertedTicketIds: string[]): Promise<void> {
  const fresh = new Set(insertedTicketIds);
  const statusEvent = (key: string, number: number, actorId: string, days: number) => ({
    ticketId: ticketId(key, number),
    actorId,
    type: "status_changed" as const,
    payload: { field: "status", from: "todo", to: "in_progress", fromCategory: "todo", toCategory: "doing" },
    createdAt: daysAgo(days),
  });
  const events = [
    statusEvent("LK", 5, owner, 6),
    statusEvent("LK", 17, member, 2),
    {
      ticketId: ticketId("LK", 14),
      actorId: owner,
      type: "field_changed" as const,
      payload: { field: "assigneeId", from: null, to: owner },
      createdAt: daysAgo(3),
    },
    {
      ticketId: ticketId("LK", 6),
      actorId: member,
      type: "worklog_added" as const,
      payload: { worklogId: seedId("LK:worklog:6:2"), minutes: 240, startedOn: dayString(-2) },
      createdAt: daysAgo(2),
    },
    statusEvent("ALT", 3, owner, 5),
    {
      ticketId: ticketId("ALT", 5),
      actorId: member,
      type: "field_changed" as const,
      payload: { field: "priority", from: "medium", to: "high" },
      createdAt: daysAgo(4),
    },
    {
      ticketId: ticketId("ALT", 7),
      actorId: owner,
      type: "field_changed" as const,
      payload: { field: "assigneeId", from: null, to: owner },
      createdAt: daysAgo(4),
    },
    statusEvent("FOM", 3, owner, 4),
    {
      ticketId: ticketId("FOM", 7),
      actorId: member,
      type: "field_changed" as const,
      payload: { field: "priority", from: "medium", to: "high" },
      createdAt: daysAgo(2),
    },
    {
      ticketId: ticketId("FOM", 6),
      actorId: member,
      type: "field_changed" as const,
      payload: { field: "assigneeId", from: null, to: member },
      createdAt: daysAgo(3),
    },
    statusEvent("KIKU", 3, owner, 6),
    {
      ticketId: ticketId("KIKU", 2),
      actorId: owner,
      type: "field_changed" as const,
      payload: { field: "assigneeId", from: null, to: member },
      createdAt: daysAgo(2),
    },
  ].filter((event) => fresh.has(event.ticketId));
  if (events.length > 0) await db.insert(ticketEvents).values(events);

  await db
    .insert(notifications)
    .values([
      {
        id: seedId("notification:LK:assigned"),
        userId: member,
        actorId: owner,
        workspaceId: workspace,
        type: "assigned",
        ticketId: ticketId("LK", 7),
        payload: { ticketKey: "LK-7" },
      },
      {
        id: seedId("notification:LK:mentioned"),
        userId: viewer,
        actorId: member,
        workspaceId: workspace,
        type: "mentioned",
        ticketId: ticketId("LK", 5),
        payload: { ticketKey: "LK-5" },
      },
      {
        id: seedId("notification:LK:commented"),
        userId: member,
        actorId: owner,
        workspaceId: workspace,
        type: "commented",
        ticketId: ticketId("LK", 6),
        payload: { ticketKey: "LK-6" },
      },
      {
        id: seedId("notification:ALT:assigned"),
        userId: member,
        actorId: owner,
        workspaceId: workspace,
        type: "assigned",
        ticketId: ticketId("ALT", 5),
        payload: { ticketKey: "ALT-5" },
      },
      {
        id: seedId("notification:ALT:mentioned"),
        userId: viewer,
        actorId: owner,
        workspaceId: workspace,
        type: "mentioned",
        ticketId: ticketId("ALT", 3),
        payload: { ticketKey: "ALT-3" },
      },
      {
        id: seedId("notification:ALT:commented"),
        userId: owner,
        actorId: member,
        workspaceId: workspace,
        type: "commented",
        ticketId: ticketId("ALT", 7),
        payload: { ticketKey: "ALT-7" },
      },
      {
        id: seedId("notification:FOM:assigned"),
        userId: member,
        actorId: owner,
        workspaceId: workspace,
        type: "assigned",
        ticketId: ticketId("FOM", 3),
        payload: { ticketKey: "FOM-3" },
      },
      {
        id: seedId("notification:FOM:mentioned"),
        userId: viewer,
        actorId: owner,
        workspaceId: workspace,
        type: "mentioned",
        ticketId: ticketId("FOM", 3),
        payload: { ticketKey: "FOM-3" },
      },
      {
        id: seedId("notification:FOM:commented"),
        userId: owner,
        actorId: member,
        workspaceId: workspace,
        type: "commented",
        ticketId: ticketId("FOM", 7),
        payload: { ticketKey: "FOM-7" },
      },
      {
        id: seedId("notification:KIKU:assigned"),
        userId: member,
        actorId: owner,
        workspaceId: workspace,
        type: "assigned",
        ticketId: ticketId("KIKU", 8),
        payload: { ticketKey: "KIKU-8" },
      },
      {
        id: seedId("notification:KIKU:mentioned"),
        userId: member,
        actorId: viewer,
        workspaceId: workspace,
        type: "mentioned",
        ticketId: ticketId("KIKU", 8),
        payload: { ticketKey: "KIKU-8" },
      },
      {
        id: seedId("notification:KIKU:commented"),
        userId: owner,
        actorId: member,
        workspaceId: workspace,
        type: "commented",
        ticketId: ticketId("KIKU", 3),
        payload: { ticketKey: "KIKU-3" },
      },
    ])
    .onConflictDoNothing();
}

/**
 * The demo workspace is MASS, not the base fixture: rename the workspace and the demo
 * people, and remove the base DEMO project, DOCS space, Weekly sync meeting and base
 * notification. Demo profile only - the base profile (e2e, tests) keeps the fixture as-is.
 * Idempotent: every statement is an update or a delete by fixed id.
 */
async function cleanBaseFixtureForMass(): Promise<void> {
  // Renames: the workspace and the four demo people (display names only; emails are fixed).
  await db.update(workspaces).set({ name: "MASS", slug: "mass" }).where(eq(workspaces.id, workspace));
  await db.update(users).set({ name: "Kenji Sato" }).where(eq(users.id, owner));
  await db.update(users).set({ name: "Yui Tanaka" }).where(eq(users.id, member));
  await db.update(users).set({ name: "Haruto Suzuki" }).where(eq(users.id, viewer));
  await db.update(users).set({ name: "Aoi Takahashi" }).where(eq(users.id, SEED_IDS.admin));

  const baseProjectId = SEED_IDS.project;
  const baseTicketIds = [SEED_IDS.epic, SEED_IDS.story, SEED_IDS.subtask];
  const baseCommentIds = [SEED_IDS.comment, SEED_IDS.reply];
  const baseSpaceId = SEED_IDS.space;
  const basePageId = SEED_IDS.page;

  // Base meeting tree (the meeting points at the DOCS page, so it goes first).
  await db.delete(meetingAttendees).where(eq(meetingAttendees.meetingId, SEED_IDS.meeting));
  await db.delete(meetingActionItems).where(eq(meetingActionItems.meetingId, SEED_IDS.meeting));
  await db.delete(meetings).where(eq(meetings.id, SEED_IDS.meeting));

  // Base wiki tree (the DOCS space and its single page).
  await db.delete(pageVersions).where(eq(pageVersions.pageId, basePageId));
  await db.delete(pageBacklinks).where(inArray(pageBacklinks.sourcePageId, [basePageId]));
  await db.delete(pageBacklinks).where(inArray(pageBacklinks.targetPageId, [basePageId]));
  await db.delete(pageLabels).where(eq(pageLabels.pageId, basePageId));
  await db.delete(pageComments).where(eq(pageComments.pageId, basePageId));
  await db.delete(pageTicketRefs).where(eq(pageTicketRefs.pageId, basePageId));
  await db.delete(stars).where(eq(stars.targetId, basePageId));
  await db.delete(pages).where(eq(pages.spaceId, baseSpaceId));
  await db.delete(spaceMembers).where(eq(spaceMembers.spaceId, baseSpaceId));
  await db.delete(spaces).where(eq(spaces.id, baseSpaceId));
  await db.delete(pageTemplates).where(eq(pageTemplates.id, SEED_IDS.template));

  // Base notification, then the DEMO project tree (children before parents).
  await db.delete(notifications).where(eq(notifications.id, SEED_IDS.notification));
  await db.delete(ticketEvents).where(inArray(ticketEvents.ticketId, baseTicketIds));
  await db.delete(ticketLinks).where(inArray(ticketLinks.sourceTicketId, baseTicketIds));
  await db.delete(ticketLinks).where(inArray(ticketLinks.targetTicketId, baseTicketIds));
  await db.delete(ticketWatchers).where(inArray(ticketWatchers.ticketId, baseTicketIds));
  await db.delete(ticketChecklistItems).where(inArray(ticketChecklistItems.ticketId, baseTicketIds));
  await db.delete(worklogs).where(inArray(worklogs.ticketId, baseTicketIds));
  await db.delete(sprintTicketHistory).where(inArray(sprintTicketHistory.ticketId, baseTicketIds));
  await db.delete(comments).where(inArray(comments.id, baseCommentIds));
  await db.delete(commentReactions).where(inArray(commentReactions.commentId, baseCommentIds));
  await db.delete(ticketLabels).where(inArray(ticketLabels.ticketId, baseTicketIds));
  await db.delete(tickets).where(inArray(tickets.id, baseTicketIds));
  await db.delete(sprints).where(eq(sprints.projectId, baseProjectId));
  await db.delete(projectReleases).where(eq(projectReleases.projectId, baseProjectId));
  await db.delete(projectComponents).where(eq(projectComponents.projectId, baseProjectId));
  await db.delete(labels).where(eq(labels.projectId, baseProjectId));
  await db.delete(projects).where(eq(projects.id, baseProjectId));

  // The e2e-leftover cleanup in seedBase() targets the deleted DEMO project; keep the
  // journal honest by no-op'ing anything that would still match on a re-run.
  logger.info("Base fixture removed for the MASS demo");
}

/** Cross-project links run last: both ends must exist, and projects seed in LK → ALT → FOM → KIKU order. */
async function seedCrossProjectLinks(): Promise<void> {
  const pairs: [string, string, string, string][] = [
    [ticketId("ALT", 7), ticketId("LK", 14), "ALT:link:7-relates:LK-14", owner],
    [ticketId("ALT", 5), ticketId("FOM", 7), "ALT:link:5-relates:FOM-7", member],
    [ticketId("FOM", 6), ticketId("LK", 6), "FOM:link:6-relates:LK-6", owner],
  ];
  await db
    .insert(ticketLinks)
    .values(
      pairs.map(([a, b, idKey, createdBy]) => ({
        id: seedId(idKey),
        sourceTicketId: [a, b].sort()[0],
        targetTicketId: [a, b].sort()[1],
        type: "relates" as const,
        createdBy,
      })),
    )
    .onConflictDoNothing();
}

export async function seedDemoData(): Promise<void> {
  await cleanBaseFixtureForMass();
  const lifekarte = await seedLifeKarte();
  const altair = await seedAltair();
  const fomalhaut = await seedFomalhaut();
  const kikuchat = await seedKikuchat();
  await seedCrossProjectLinks();
  await seedMassHandbook();
  await seedMassWeekly();
  await seedActivity([...lifekarte, ...altair, ...fomalhaut, ...kikuchat]);
  logger.info("Seed complete (demo)");
}
