import type { Locale } from "@/i18n/config";
import type { Ctx } from "@/lib/permissions/can";
import { getScoped } from "@/lib/projects/service";
import { getActiveSprint } from "@/lib/sprints/queries";
import { getByKey } from "@/lib/tickets/read-model-detail";
import { countTickets, listTickets } from "@/lib/tickets/read-model-list";
import { recentPages } from "@/lib/wiki/read-model";
import { listForTicket } from "@/lib/comments/read-model";

export type ProjectChatContext = {
  context: string;
  omitted: number;
  totalOpen: number;
};

const CONTEXT_CAP = 16_000;
const MENTIONED_LIMIT = 3;
const MENTIONED_DESCRIPTION_CAP = 2_000;
const PROJECT_DESCRIPTION_CAP = 500;

const PRIORITY_RANK: Record<string, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };

function priorityRank(priority: string): number {
  return PRIORITY_RANK[priority] ?? 2;
}

/**
 * Builds a project context bundle for the chat assistant. Mentioned tickets
 * (keys found in the question) come first, then blocked tickets, then tickets in
 * the active sprint, then the rest by priority. The bundle is capped at 16,000
 * characters and reports how many open tickets were left out.
 */
export async function buildProjectContext(input: {
  ctx: Ctx;
  workspaceId: string;
  projectKey: string;
  question: string;
  locale: Locale;
}): Promise<ProjectChatContext> {
  const project = await getScoped(input.ctx, input.workspaceId, input.projectKey);

  const [openTickets, totalOpen, activeSprint] = await Promise.all([
    listTickets(input.ctx, input.workspaceId, input.projectKey, { openOnly: true, limit: 200 }),
    countTickets(input.ctx, input.workspaceId, input.projectKey, { openOnly: true }),
    getActiveSprint(input.ctx, input.workspaceId, input.projectKey),
  ]);

  const doneSprintTickets = activeSprint
    ? await listTickets(input.ctx, input.workspaceId, input.projectKey, { sprintId: activeSprint.id, category: "done", limit: 200 })
    : [];

  const mentionedKeys = [...new Set(input.question.match(new RegExp(`\\b${project.key}-\\d+\\b`, "gi")) ?? [])].slice(0, MENTIONED_LIMIT);
  const mentioned = [];
  for (const key of mentionedKeys) {
    try {
      mentioned.push(await getByKey(input.ctx, input.workspaceId, key));
    } catch {
      // Out of reach or unknown: skip silently.
    }
  }

  const byAssignee = new Map<string, { count: number; points: number }>();
  for (const ticket of openTickets) {
    const name = ticket.assignee?.name ?? "Unassigned";
    const entry = byAssignee.get(name) ?? { count: 0, points: 0 };
    entry.count += 1;
    entry.points += ticket.points ?? 0;
    byAssignee.set(name, entry);
  }

  const sortedOpen = [...openTickets].sort((a, b) => {
    if (a.blocked !== b.blocked) return a.blocked ? -1 : 1;
    const aInSprint = activeSprint && a.sprintId === activeSprint.id ? 1 : 0;
    const bInSprint = activeSprint && b.sprintId === activeSprint.id ? 1 : 0;
    if (aInSprint !== bInSprint) return bInSprint - aInSprint;
    return priorityRank(a.priority) - priorityRank(b.priority);
  });

  const lines: string[] = [];
  lines.push(`Project: ${project.key} — ${project.name}`);
  if (project.description) lines.push(`Description: ${project.description.slice(0, PROJECT_DESCRIPTION_CAP)}`);
  if (activeSprint) {
    lines.push(
      `Active sprint: ${activeSprint.name} (${activeSprint.startDate} to ${activeSprint.endDate}), goal: ${activeSprint.goal ?? "none"}, ${activeSprint.completedPoints}/${activeSprint.totalPoints} points done, ${activeSprint.incompleteCount} incomplete`,
    );
  }
  lines.push(`Open tickets: ${totalOpen} (showing ${openTickets.length})`);
  lines.push(
    "Per assignee (open): " + [...byAssignee.entries()].map(([name, value]) => `${name}: ${value.count} (${value.points} pts)`).join(", "),
  );

  if (mentioned.length > 0) {
    lines.push("Mentioned tickets:");
    for (const ticket of mentioned) {
      lines.push(
        `- ${ticket.key}: ${ticket.title} [${ticket.type}, ${ticket.status}, ${ticket.priority}]${ticket.assignee ? ` assignee ${ticket.assignee.name}` : ""}${ticket.points ? ` ${ticket.points}pts` : ""}${ticket.blocked ? " BLOCKED" : ""}`,
      );
      if (ticket.description) lines.push(`  Description: ${ticket.description.slice(0, MENTIONED_DESCRIPTION_CAP)}`);
    }
  }

  lines.push("Open tickets (key · title · type · status · priority · assignee · points · flags):");
  for (const ticket of sortedOpen) {
    lines.push(
      `- ${ticket.key}: ${ticket.title} [${ticket.type}, ${ticket.status}, ${ticket.priority}]${ticket.assignee ? ` ${ticket.assignee.name}` : " unassigned"}${ticket.points ? ` ${ticket.points}pts` : ""}${ticket.blocked ? " BLOCKED" : ""}${activeSprint && ticket.sprintId === activeSprint.id ? " (in sprint)" : ""}`,
    );
  }

  if (doneSprintTickets.length > 0) {
    lines.push("Done in active sprint:");
    for (const ticket of doneSprintTickets) lines.push(`- ${ticket.key}: ${ticket.title}`);
  }

  // Recent wiki pages (title + excerpt) for extra context.
  try {
    const wikiPages = await recentPages(input.ctx, input.workspaceId, 5);
    if (wikiPages.length > 0) {
      lines.push("Recent wiki pages (title — excerpt):");
      for (const page of wikiPages) {
        lines.push(`- ${page.title}${page.excerpt ? ` — ${page.excerpt}` : ""}`);
      }
    }
  } catch {
    // Wiki may be unavailable; skip silently.
  }

  // Comments on mentioned tickets.
  if (mentioned.length > 0) {
    lines.push("Comments on mentioned tickets:");
    for (const ticket of mentioned) {
      try {
        const comments = await listForTicket(input.ctx, input.workspaceId, ticket.key);
        if (comments.length > 0) {
          lines.push(`- ${ticket.key}:`);
          for (const comment of comments.slice(0, 5)) {
            const body = (comment.body ?? "").slice(0, 300);
            if (body) lines.push(`  • ${body}`);
          }
        }
      } catch {
        // Skip.
      }
    }
  }

  let context = lines.join("\n");
  const omitted = Math.max(0, totalOpen - openTickets.length);
  if (context.length > CONTEXT_CAP) {
    context = context.slice(0, CONTEXT_CAP - 100) + "\n… (context truncated to 16,000 characters)";
  }
  if (omitted > 0) {
    context += `\nNote: showing ${openTickets.length} of ${totalOpen} open tickets; per-assignee figures cover only those shown.`;
  }

  return { context, omitted, totalOpen };
}
