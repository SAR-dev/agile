import "server-only";
import { inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { tickets } from "@/db/schema/tickets";
import { listForTicketPage } from "@/lib/comments/read-model";
import { NotFoundError } from "@/lib/errors";
import { can } from "@/lib/permissions/can";
import { getByKey } from "@/lib/tickets/read-model-detail";
import type { TicketDetail, TicketSummary } from "@/lib/tickets/types";
import { formatTicketKey } from "@/lib/utils";
import { ticketBacklinks } from "@/lib/wiki/read-model";
import { type ReferenceScope, readablePages } from "./chat-references";
import { isProjectTicket } from "./chat-subject";
import { CONTEXT_CAP } from "./project-context";
import type { ChatReference, TicketContextView } from "./reference-types";

const DESCRIPTION_CAP = 6_000;
const COMMENT_LIMIT = 30;
const COMMENT_CAP = 600;
const RELATED_LIMIT = 30;
const RELATED_DESCRIPTION_CAP = 300;
const PAGE_LIMIT = 10;
const PAGE_EXCERPT_CAP = 1_200;
/** A piece smaller than this is not worth sending in part. */
const MIN_PIECE = 200;
const PAGE_LINK = /\/wiki\/[^/\s"]+\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;

/** One piece of context. `ref` lists it for the reader; `name` is what to report if it is cut. */
export type ContextEntry = { text: string; ref?: ChatReference; name?: string };

/** Fills `cap` characters in the order given, so callers put the most important entries first. */
export function fitEntries(entries: ContextEntry[], cap: number) {
  const lines: string[] = [];
  const items: ChatReference[] = [];
  const cut = new Set<string>();
  let commentsCut = false;
  let room = cap;
  for (const entry of entries) {
    const fits = entry.text.length + 1 <= room;
    if (!fits) {
      if (entry.name) cut.add(entry.name);
      else commentsCut = true;
      if (room < MIN_PIECE) continue;
    }
    const text = fits ? entry.text : `${entry.text.slice(0, room - 14)}\n[shortened]`;
    lines.push(text);
    room -= text.length + 1;
    if (entry.ref) items.push(entry.ref);
  }
  return { block: lines.join("\n"), items, cut: [...cut], commentsCut };
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

function ticketItem(id: string, key: string, title: string): ChatReference {
  return { kind: "ticket", id, label: key, detail: title, path: `tickets/${key}` };
}

async function loadComments(scope: ReferenceScope, key: string) {
  const page = await listForTicketPage(scope.ctx, scope.workspaceId, key);
  const flat: { author: string; date: string; body: string; pinned: boolean }[] = [];
  const visit = (nodes: typeof page.roots) => {
    for (const node of nodes) {
      if (!node.deletedAt && node.body.trim()) {
        flat.push({ author: node.author.name, date: node.createdAt, body: oneLine(node.body), pinned: node.pinnedAt !== null });
      }
      visit(node.replies);
    }
  };
  visit(page.pinned ? [page.pinned, ...page.roots] : page.roots);
  flat.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date));
  return { comments: flat.slice(0, COMMENT_LIMIT), more: page.hasMore || flat.length > COMMENT_LIMIT };
}

/** Parent, children and linked tickets, keeping only those in projects the person may open. */
async function relatedTickets(scope: ReferenceScope, detail: TicketDetail) {
  const parent = detail.parentKey ? await getByKey(scope.ctx, scope.workspaceId, detail.parentKey).catch(() => null) : null;
  const candidates: { relation: string; ticket: TicketSummary }[] = [
    ...(parent ? [{ relation: "parent", ticket: parent }] : []),
    ...detail.children.map((ticket) => ({ relation: "child", ticket })),
    ...detail.linked.map(({ type, ticket }) => ({ relation: type, ticket })),
  ];
  if (candidates.length === 0) return [];
  const rows = await db
    .select({ id: tickets.id, projectId: tickets.projectId, description: tickets.descriptionText, deletedAt: tickets.deletedAt })
    .from(tickets)
    .where(
      inArray(
        tickets.id,
        candidates.map((entry) => entry.ticket.id),
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  const seen = new Set([detail.id]);
  return candidates.flatMap(({ relation, ticket }) => {
    const row = byId.get(ticket.id);
    if (!row || row.deletedAt || seen.has(ticket.id)) return [];
    if (!can(scope.ctx, "ticket:view", { workspaceId: scope.workspaceId, projectId: row.projectId })) return [];
    seen.add(ticket.id);
    return [{ relation, ticket, description: oneLine(row.description ?? "") }];
  });
}

/** Published pages that mention the ticket, or that its description links to, under the person's page access. */
async function relatedPages(scope: ReferenceScope, detail: TicketDetail) {
  const mentions = await ticketBacklinks(scope.ctx, scope.workspaceId, detail.id);
  const text = `${detail.description} ${JSON.stringify(detail.descriptionJson ?? "")}`;
  const ids = new Set(mentions.map((page) => page.pageId));
  for (const match of text.matchAll(PAGE_LINK)) ids.add((match[1] ?? "").toLowerCase());
  return ids.size > 0 ? readablePages(scope.ctx, scope.workspaceId, { ids: [...ids] }) : [];
}

/**
 * What the AI reads for a ticket chat: the ticket, its comments, parent and
 * children, linked tickets, then wiki excerpts. Links are followed one level.
 */
export async function buildTicketContext(
  scope: ReferenceScope,
  ticketId: string,
  cap = CONTEXT_CAP,
): Promise<TicketContextView & { block: string }> {
  const { projectKey } = scope;
  if (!projectKey || !(await isProjectTicket(scope, ticketId))) throw new NotFoundError("Ticket not found");
  const [row] = await db
    .select({ number: tickets.number })
    .from(tickets)
    .where(inArray(tickets.id, [ticketId]));
  if (!row) throw new NotFoundError("Ticket not found");
  const key = formatTicketKey(projectKey, row.number);
  const detail = await getByKey(scope.ctx, scope.workspaceId, key);
  const [{ comments, more }, related, pages] = await Promise.all([
    loadComments(scope, key),
    relatedTickets(scope, detail),
    relatedPages(scope, detail),
  ]);

  const description = detail.description || "none";
  const entries: ContextEntry[] = [
    {
      name: key,
      ref: ticketItem(detail.id, key, detail.title),
      text: [
        `Current ticket ${key}: ${oneLine(detail.title)} [${detail.type}, ${detail.status}, ${detail.priority}]${detail.blocked ? " BLOCKED" : ""}`,
        `Assignee: ${detail.assignee?.name ?? "unassigned"}; points: ${detail.points ?? "none"}; due: ${detail.dueDate ?? "none"}`,
        `Description: ${description.slice(0, DESCRIPTION_CAP)}`,
      ].join("\n"),
    },
  ];
  if (comments.length > 0) entries.push({ text: `Comments on ${key}:` });
  for (const comment of comments) {
    const pin = comment.pinned ? " [pinned]" : "";
    entries.push({ text: `- ${comment.author} (${comment.date.slice(0, 10)})${pin}: ${comment.body.slice(0, COMMENT_CAP)}` });
  }
  for (const { relation, ticket, description: body } of related.slice(0, RELATED_LIMIT)) {
    const name = formatTicketKey(ticket.projectKey, ticket.number);
    entries.push({
      name,
      ref: ticketItem(ticket.id, name, ticket.title),
      text: `Related ticket (${relation}) ${name}: ${oneLine(ticket.title)} [${ticket.status}]${body ? ` - ${body.slice(0, RELATED_DESCRIPTION_CAP)}` : ""}`,
    });
  }
  for (const page of pages.slice(0, PAGE_LIMIT)) {
    entries.push({
      name: page.title,
      ref: { kind: "page", id: page.id, label: page.title, detail: page.spaceName, path: `wiki/${page.spaceKey}/${page.id}` },
      text: `Wiki page "${oneLine(page.title)}": ${oneLine(page.contentText ?? "").slice(0, PAGE_EXCERPT_CAP)}`,
    });
  }

  const fitted = fitEntries(entries, cap);
  const cut = new Set(fitted.cut);
  if (description.length > DESCRIPTION_CAP) cut.add(key);
  for (const { ticket } of related.slice(RELATED_LIMIT)) cut.add(formatTicketKey(ticket.projectKey, ticket.number));
  for (const page of pages.slice(PAGE_LIMIT)) cut.add(page.title);
  const commentsCut = fitted.commentsCut || more || comments.some((comment) => comment.body.length > COMMENT_CAP);
  return { ...fitted, cut: [...cut], commentsCut };
}
