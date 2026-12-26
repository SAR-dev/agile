import type { Locale } from "@/i18n/config";
import { listForTicket } from "@/lib/comments/read-model";
import type { Ctx } from "@/lib/permissions/can";
import { getScoped } from "@/lib/projects/service";
import { getActiveSprint } from "@/lib/sprints/queries";
import { getByKey } from "@/lib/tickets/read-model-detail";
import { countTickets, listTickets } from "@/lib/tickets/read-model-list";
import { recentPages } from "@/lib/wiki/read-model";

export type ProjectChatContext = {
  context: string;
  omitted: number;
  totalOpen: number;
};

export type ContextTicket = {
  key: string;
  title: string;
  type: string;
  status: string;
  priority: string;
  assigneeName: string | null;
  points: number | null;
  blocked: boolean;
  sprintId: string | null;
  description?: string | null;
};

export type ContextComment = {
  authorName: string;
  createdAt: string;
  body: string;
  pinned: boolean;
};

export type ContextWikiPage = {
  title: string;
  spaceKey: string;
  excerpt: string | null;
};

export type FormatProjectContextInput = {
  project: { key: string; name: string; description: string | null };
  activeSprint: {
    id: string;
    name: string;
    startDate: string | null;
    endDate: string | null;
    goal: string | null;
    completedPoints: number;
    totalPoints: number;
    incompleteCount: number;
  } | null;
  totalOpen: number;
  openTickets: ContextTicket[];
  doneSprintTickets: { key: string; title: string }[];
  mentioned: ContextTicket[];
  commentsByTicket: Record<string, ContextComment[]>;
  wikiPages: ContextWikiPage[];
  cap?: number;
};

export const CONTEXT_CAP = 16_000;
const MENTIONED_LIMIT = 3;
const MENTIONED_DESCRIPTION_CAP = 2_000;
const PROJECT_DESCRIPTION_CAP = 500;
const COMMENT_LIMIT_PER_TICKET = 5;
const COMMENT_BODY_CAP = 300;
const WIKI_LIMIT = 5;
const WIKI_EXCERPT_CAP = 140;
const PRIORITY_RANK: Record<string, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };

function priorityRank(priority: string): number {
  return PRIORITY_RANK[priority] ?? 2;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanText(text: string, maxChars: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, maxChars);
}

/** Extracts up to MENTIONED_LIMIT unique ticket keys belonging to `projectKey` (case-insensitive). */
export function extractMentionedKeys(question: string, projectKey: string, limit = MENTIONED_LIMIT): string[] {
  const pattern = new RegExp(`\\b${escapeRegExp(projectKey)}-\\d+\\b`, "gi");
  const matches = question.match(pattern) ?? [];
  const unique = new Set<string>();
  for (const match of matches) {
    unique.add(match.toUpperCase());
    if (unique.size >= limit) break;
  }
  return [...unique];
}

function formatSprintDates(startDate: string | null, endDate: string | null): string {
  if (startDate && endDate) return `${startDate} to ${endDate}`;
  if (startDate) return `starts ${startDate}`;
  if (endDate) return `ends ${endDate}`;
  return "no dates";
}

function formatTicketLine(ticket: ContextTicket, activeSprintId: string | null): string {
  const assignee = ticket.assigneeName ?? "unassigned";
  const points = ticket.points ? ` ${ticket.points}pts` : "";
  const blocked = ticket.blocked ? " BLOCKED" : "";
  const inSprint = activeSprintId && ticket.sprintId === activeSprintId ? " (in sprint)" : "";
  const title = cleanText(ticket.title, 200);
  return `- ${ticket.key}: ${title} [${ticket.type}, ${ticket.status}, ${ticket.priority}] ${assignee}${points}${blocked}${inSprint}`;
}

function formatAssigneeLine(tickets: ContextTicket[]): string {
  const byAssignee = new Map<string, { count: number; points: number }>();
  for (const ticket of tickets) {
    const name = ticket.assigneeName ?? "Unassigned";
    const entry = byAssignee.get(name) ?? { count: 0, points: 0 };
    entry.count += 1;
    entry.points += ticket.points ?? 0;
    byAssignee.set(name, entry);
  }
  if (byAssignee.size === 0) return "Per assignee (open): none";
  const parts = [...byAssignee.entries()]
    .sort((a, b) => b[1].count - a[1].count || b[1].points - a[1].points)
    .map(([name, value]) => `${name}: ${value.count} (${value.points} pts)`);
  return `Per assignee (open): ${parts.join(", ")}`;
}

function pushLineIfFits(lines: string[], used: { chars: number }, line: string, budget: number): boolean {
  const cost = line.length + 1;
  if (used.chars + cost > budget) return false;
  lines.push(line);
  used.chars += cost;
  return true;
}

/**
 * Formats and budgets the project context strictly on whole lines within `cap`
 * characters (default 16,000). Priority order: header & summary, mentioned
 * tickets, pinned/recent comments on mentioned tickets, open tickets (blocked,
 * active sprint, priority), done tickets in active sprint, then recent
 * accessible workspace wiki pages. Per-assignee figures and `omitted` reflect
 * the exact open tickets kept in the output.
 */
export function formatProjectContext(input: FormatProjectContextInput): ProjectChatContext {
  const cap = input.cap ?? CONTEXT_CAP;
  const activeSprintId = input.activeSprint?.id ?? null;

  const headerLines: string[] = [`Project: ${input.project.key} — ${input.project.name}`];
  if (input.project.description) {
    headerLines.push(`Description: ${cleanText(input.project.description, PROJECT_DESCRIPTION_CAP)}`);
  }
  if (input.activeSprint) {
    const s = input.activeSprint;
    headerLines.push(
      `Active sprint: ${s.name} (${formatSprintDates(s.startDate, s.endDate)}), ` +
        `goal: ${s.goal ? cleanText(s.goal, 200) : "none"}, ` +
        `${s.completedPoints}/${s.totalPoints} points done, ${s.incompleteCount} incomplete`,
    );
  }

  // Reserve space for the open-ticket summary, per-assignee line, and worst-case omission notice.
  const fullAssigneeLine = formatAssigneeLine(input.openTickets);
  const maxNoteLine =
    input.totalOpen > 0
      ? `Note: showing ${input.totalOpen} of ${input.totalOpen} open tickets; per-assignee figures cover only those shown.`
      : "";
  const summaryReservation =
    `Open tickets: ${input.totalOpen} (showing ${input.totalOpen})\n`.length +
    fullAssigneeLine.length +
    1 +
    (maxNoteLine ? maxNoteLine.length + 1 : 0);

  const headerBudget = Math.max(0, cap - summaryReservation);
  const used = { chars: headerLines.join("\n").length + 1 };
  const bodyLines: string[] = [];

  // 1. Mentioned tickets.
  if (input.mentioned.length > 0) {
    const heading = "Mentioned tickets:";
    if (pushLineIfFits(bodyLines, used, heading, headerBudget)) {
      for (const ticket of input.mentioned) {
        pushLineIfFits(bodyLines, used, formatTicketLine(ticket, activeSprintId), headerBudget);
        if (ticket.description) {
          pushLineIfFits(bodyLines, used, `  Description: ${cleanText(ticket.description, MENTIONED_DESCRIPTION_CAP)}`, headerBudget);
        }
      }
    }
  }

  // 2. Pinned & newest non-deleted comments on mentioned tickets.
  const commentBlocks: string[] = [];
  for (const ticket of input.mentioned) {
    const comments = (input.commentsByTicket[ticket.key] ?? []).slice(0, COMMENT_LIMIT_PER_TICKET);
    if (comments.length === 0) continue;
    commentBlocks.push(`- ${ticket.key}:`);
    for (const comment of comments) {
      const date = comment.createdAt.slice(0, 10);
      const pin = comment.pinned ? " [pinned]" : "";
      const body = cleanText(comment.body, COMMENT_BODY_CAP);
      if (body) commentBlocks.push(`  • ${comment.authorName} (${date})${pin}: ${body}`);
    }
  }
  if (commentBlocks.length > 0) {
    if (pushLineIfFits(bodyLines, used, "Comments on mentioned tickets:", headerBudget)) {
      for (const line of commentBlocks) {
        if (!pushLineIfFits(bodyLines, used, line, headerBudget)) break;
      }
    }
  }

  // 3. Open tickets sorted: blocked -> active sprint -> priority.
  const sortedOpen = [...input.openTickets].sort((a, b) => {
    if (a.blocked !== b.blocked) return a.blocked ? -1 : 1;
    const aInSprint = activeSprintId && a.sprintId === activeSprintId ? 1 : 0;
    const bInSprint = activeSprintId && b.sprintId === activeSprintId ? 1 : 0;
    if (aInSprint !== bInSprint) return bInSprint - aInSprint;
    return priorityRank(a.priority) - priorityRank(b.priority);
  });

  const shownOpen: ContextTicket[] = [];
  if (sortedOpen.length > 0) {
    const heading = "Open tickets (key · title · type · status · priority · assignee · points · flags):";
    if (pushLineIfFits(bodyLines, used, heading, headerBudget)) {
      for (const ticket of sortedOpen) {
        if (!pushLineIfFits(bodyLines, used, formatTicketLine(ticket, activeSprintId), headerBudget)) break;
        shownOpen.push(ticket);
      }
    }
  }

  // 4. Done tickets in the active sprint.
  if (input.doneSprintTickets.length > 0) {
    if (pushLineIfFits(bodyLines, used, "Done in active sprint:", headerBudget)) {
      for (const ticket of input.doneSprintTickets) {
        if (!pushLineIfFits(bodyLines, used, `- ${ticket.key}: ${cleanText(ticket.title, 200)}`, headerBudget)) break;
      }
    }
  }

  // 5. Recent accessible workspace wiki pages (filtered by user access in recentPages).
  const wikiLines = input.wikiPages.slice(0, WIKI_LIMIT).map((page) => {
    const excerpt = page.excerpt ? ` — ${cleanText(page.excerpt, WIKI_EXCERPT_CAP)}` : "";
    return `- [${page.spaceKey}] ${cleanText(page.title, 140)}${excerpt}`;
  });
  if (wikiLines.length > 0) {
    if (pushLineIfFits(bodyLines, used, "Recent accessible workspace wiki pages (title · space · excerpt):", headerBudget)) {
      for (const line of wikiLines) {
        if (!pushLineIfFits(bodyLines, used, line, headerBudget)) break;
      }
    }
  }

  const omitted = Math.max(0, input.totalOpen - shownOpen.length);
  const summaryLines = [`Open tickets: ${input.totalOpen} (showing ${shownOpen.length})`, formatAssigneeLine(shownOpen)];
  const noteLines =
    omitted > 0
      ? [`Note: showing ${shownOpen.length} of ${input.totalOpen} open tickets; per-assignee figures cover only those shown.`]
      : [];

  let context = [...headerLines, ...summaryLines, ...bodyLines, ...noteLines].join("\n");
  if (context.length > cap) {
    context = [...headerLines, ...summaryLines, ...noteLines].join("\n").slice(0, cap);
  }
  return { context, omitted, totalOpen: input.totalOpen };
}

export function collectComments(nodes: Awaited<ReturnType<typeof listForTicket>>): ContextComment[] {
  const flat: ContextComment[] = [];
  const visit = (list: typeof nodes) => {
    for (const node of list) {
      if (!node.deletedAt && node.body.trim().length > 0) {
        flat.push({
          authorName: node.author.name,
          createdAt: node.createdAt,
          body: node.body,
          pinned: node.pinnedAt !== null,
        });
      }
      if (node.replies.length > 0) visit(node.replies);
    }
  };
  visit(nodes);
  return flat
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, COMMENT_LIMIT_PER_TICKET);
}

/**
 * Loads project, active sprint, open/done tickets, mentioned ticket details +
 * comments, and recent accessible workspace wiki pages, then formats them
 * within the 16,000-character budget.
 */
export async function buildProjectContext(input: {
  ctx: Ctx;
  workspaceId: string;
  projectKey: string;
  question: string;
  locale: Locale;
  /** Characters available; referenced items take their share first. */
  cap?: number;
  /** Tickets already sent in full as references. */
  skipKeys?: string[];
}): Promise<ProjectChatContext> {
  const project = await getScoped(input.ctx, input.workspaceId, input.projectKey);
  const [openRows, totalOpen, activeSprint, wikiRows] = await Promise.all([
    listTickets(input.ctx, input.workspaceId, input.projectKey, { openOnly: true, limit: 200 }),
    countTickets(input.ctx, input.workspaceId, input.projectKey, { openOnly: true }),
    getActiveSprint(input.ctx, input.workspaceId, input.projectKey),
    recentPages(input.ctx, input.workspaceId, WIKI_LIMIT).catch(() => []),
  ]);
  const doneRows = activeSprint
    ? await listTickets(input.ctx, input.workspaceId, input.projectKey, { sprintId: activeSprint.id, category: "done", limit: 200 })
    : [];

  const mentionedKeys = extractMentionedKeys(input.question, project.key, MENTIONED_LIMIT).filter((key) => !input.skipKeys?.includes(key));
  const mentioned: ContextTicket[] = [];
  const commentsByTicket: Record<string, ContextComment[]> = {};
  for (const key of mentionedKeys) {
    try {
      const detail = await getByKey(input.ctx, input.workspaceId, key);
      mentioned.push({
        key: detail.key,
        title: detail.title,
        type: detail.type,
        status: detail.status,
        priority: detail.priority,
        assigneeName: detail.assignee?.name ?? null,
        points: detail.points ?? null,
        blocked: detail.blocked,
        sprintId: detail.sprintId,
        description: detail.description,
      });
      const commentNodes = await listForTicket(input.ctx, input.workspaceId, detail.key).catch(() => []);
      commentsByTicket[detail.key] = collectComments(commentNodes);
    } catch {
      // Out of reach or unknown: skip silently.
    }
  }

  return formatProjectContext({
    cap: input.cap,
    project: { key: project.key, name: project.name, description: project.description ?? null },
    activeSprint: activeSprint
      ? {
          id: activeSprint.id,
          name: activeSprint.name,
          startDate: activeSprint.startDate ?? null,
          endDate: activeSprint.endDate ?? null,
          goal: activeSprint.goal ?? null,
          completedPoints: activeSprint.completedPoints,
          totalPoints: activeSprint.totalPoints,
          incompleteCount: activeSprint.incompleteCount,
        }
      : null,
    totalOpen,
    openTickets: openRows.map((ticket) => ({
      key: ticket.key,
      title: ticket.title,
      type: ticket.type,
      status: ticket.status,
      priority: ticket.priority,
      assigneeName: ticket.assignee?.name ?? null,
      points: ticket.points ?? null,
      blocked: ticket.blocked,
      sprintId: ticket.sprintId,
    })),
    doneSprintTickets: doneRows.map((ticket) => ({ key: ticket.key, title: ticket.title })),
    mentioned,
    commentsByTicket,
    wikiPages: wikiRows.map((page) => ({ title: page.title, spaceKey: page.spaceKey, excerpt: page.excerpt ?? null })),
  });
}
