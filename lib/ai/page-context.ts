import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { pages, pageTicketRefs, pageVersions } from "@/db/schema/wiki";
import { statuses } from "@/db/schema/workspaces";
import { NotFoundError } from "@/lib/errors";
import { can } from "@/lib/permissions/can";
import { formatTicketKey } from "@/lib/utils";
import { pageLinkIdsFromJson } from "@/lib/wiki/content";
import { listChildPages } from "@/lib/wiki/macros";
import { listPageComments } from "@/lib/wiki/page-comments";
import { type ReferenceScope, readablePages } from "./chat-references";
import { CONTEXT_CAP } from "./project-context";
import type { TicketContextView } from "./reference-types";
import { type ContextEntry, fitEntries } from "./ticket-context";

const BODY_CAP = 10_000;
const COMMENT_LIMIT = 30;
const COMMENT_CAP = 600;
const PAGE_LIMIT = 10;
const PAGE_EXCERPT_CAP = 1_200;
const TICKET_LIMIT = 30;
const TICKET_DESCRIPTION_CAP = 300;
/** Ordinary links to a page; page chips are read from the document itself. */
const PAGE_URL = /\/wiki\/[^/\s"]+\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

type ReadablePage = Awaited<ReturnType<typeof readablePages>>[number];

/** The readable ones among `ids`, in the order given. */
async function inOrder(scope: ReferenceScope, ids: string[]): Promise<ReadablePage[]> {
  if (ids.length === 0) return [];
  const rows = await readablePages(scope.ctx, scope.workspaceId, { ids });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Open comment threads, the pinned one first, then newest first. Closed threads are not read. */
async function loadComments(scope: ReferenceScope, spaceKey: string, pageId: string) {
  const list = await listPageComments(scope.ctx, scope.workspaceId, spaceKey, pageId, { limit: COMMENT_LIMIT });
  const flat: { author: string; date: string; body: string; pinned: boolean }[] = [];
  const visit = (nodes: typeof list.roots) => {
    for (const node of nodes) {
      if (node.bodyText.trim()) {
        flat.push({ author: node.author, date: node.createdAt, body: oneLine(node.bodyText), pinned: node.pinnedAt !== null });
      }
      visit(node.replies);
    }
  };
  visit(list.pinned ? [list.pinned, ...list.roots] : list.roots);
  flat.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date));
  return { comments: flat.slice(0, COMMENT_LIMIT), more: list.nextCursor !== null || flat.length > COMMENT_LIMIT };
}

/** Tickets the published page mentions, keeping only those in projects the person may open. */
async function mentionedTickets(scope: ReferenceScope, pageId: string) {
  const rows = await db
    .select({
      id: tickets.id,
      number: tickets.number,
      title: tickets.title,
      description: tickets.descriptionText,
      projectId: tickets.projectId,
      projectKey: projects.key,
      status: statuses.key,
    })
    .from(pageTicketRefs)
    .innerJoin(tickets, eq(tickets.id, pageTicketRefs.ticketId))
    .innerJoin(projects, eq(projects.id, tickets.projectId))
    .innerJoin(statuses, eq(statuses.id, tickets.statusId))
    .where(and(eq(pageTicketRefs.pageId, pageId), eq(projects.workspaceId, scope.workspaceId), isNull(tickets.deletedAt)))
    .orderBy(asc(projects.key), asc(tickets.number));
  return rows.filter((row) => can(scope.ctx, "ticket:view", { workspaceId: scope.workspaceId, projectId: row.projectId }));
}

function pageEntry(relation: string, page: ReadablePage): ContextEntry {
  return {
    name: page.title,
    ref: { kind: "page", id: page.id, label: page.title, detail: page.spaceName, path: `wiki/${page.spaceKey}/${page.id}` },
    text: `${relation} "${oneLine(page.title)}": ${oneLine(page.contentText ?? "").slice(0, PAGE_EXCERPT_CAP)}`,
  };
}

/**
 * What the AI reads for a wiki page chat: the page, its comments, child pages,
 * linked pages, then the tickets it mentions. Links are followed one level.
 */
export async function buildPageContext(
  scope: ReferenceScope,
  pageId: string,
  cap = CONTEXT_CAP,
): Promise<TicketContextView & { block: string }> {
  const [page] = await readablePages(scope.ctx, scope.workspaceId, { ids: [pageId] });
  if (!page) throw new NotFoundError("Page not found");
  const [version] = await db
    .select({ content: pageVersions.contentJson })
    .from(pages)
    .innerJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .where(eq(pages.id, page.id));
  const [{ comments, more }, children, mentioned] = await Promise.all([
    loadComments(scope, page.spaceKey, page.id),
    listChildPages(scope.ctx, scope.workspaceId, page.spaceKey, page.id),
    mentionedTickets(scope, page.id),
  ]);
  const childPages = await inOrder(
    scope,
    children.map((child) => child.id),
  );
  const linkIds = new Set(pageLinkIdsFromJson(version?.content));
  for (const match of JSON.stringify(version?.content ?? "").matchAll(PAGE_URL)) linkIds.add((match[1] ?? "").toLowerCase());
  for (const seen of [page, ...childPages]) linkIds.delete(seen.id);
  const linkedPages = await inOrder(scope, [...linkIds]);

  const body = page.contentText?.trim() || "none";
  const entries: ContextEntry[] = [
    {
      name: page.title,
      ref: { kind: "page", id: page.id, label: page.title, detail: page.spaceName, path: `wiki/${page.spaceKey}/${page.id}` },
      text: `Current wiki page "${oneLine(page.title)}" (space ${oneLine(page.spaceName)}):\n${body.slice(0, BODY_CAP)}`,
    },
  ];
  if (comments.length > 0) entries.push({ text: "Comments on the current page:" });
  for (const comment of comments) {
    const pin = comment.pinned ? " [pinned]" : "";
    entries.push({ text: `- ${comment.author} (${comment.date.slice(0, 10)})${pin}: ${comment.body.slice(0, COMMENT_CAP)}` });
  }
  entries.push(...childPages.slice(0, PAGE_LIMIT).map((child) => pageEntry("Child page", child)));
  entries.push(...linkedPages.slice(0, PAGE_LIMIT).map((linked) => pageEntry("Linked page", linked)));
  for (const ticket of mentioned.slice(0, TICKET_LIMIT)) {
    const key = formatTicketKey(ticket.projectKey, ticket.number);
    const description = oneLine(ticket.description ?? "").slice(0, TICKET_DESCRIPTION_CAP);
    entries.push({
      name: key,
      ref: { kind: "ticket", id: ticket.id, label: key, detail: ticket.title, path: `tickets/${key}` },
      text: `Mentioned ticket ${key}: ${oneLine(ticket.title)} [${ticket.status}]${description ? ` - ${description}` : ""}`,
    });
  }

  const fitted = fitEntries(entries, cap);
  const cut = new Set(fitted.cut);
  if (body.length > BODY_CAP) cut.add(page.title);
  for (const extra of [...childPages.slice(PAGE_LIMIT), ...linkedPages.slice(PAGE_LIMIT)]) cut.add(extra.title);
  for (const ticket of mentioned.slice(TICKET_LIMIT)) cut.add(formatTicketKey(ticket.projectKey, ticket.number));
  const commentsCut = fitted.commentsCut || more || comments.some((comment) => comment.body.length > COMMENT_CAP);
  return { ...fitted, cut: [...cut], commentsCut };
}
