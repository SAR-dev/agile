import "server-only";
import { and, desc, eq, ilike, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { aiChatReferences } from "@/db/schema/ai-chat";
import { tickets } from "@/db/schema/tickets";
import { pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { listForTicket } from "@/lib/comments/read-model";
import { likePattern } from "@/lib/like";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { getByKey } from "@/lib/tickets/read-model-detail";
import { listTickets } from "@/lib/tickets/read-model-list";
import { formatTicketKey } from "@/lib/utils";
import { accessColumns, accessJoins, canRead } from "@/lib/wiki/page-visibility";
import { collectComments, extractMentionedKeys } from "./project-context";
import { type ChatReference, MAX_REFERENCES, type ReferenceId } from "./reference-types";

export const REFERENCES_CAP = 10_000;
export const REFERENCE_CAP = 6_000;
const SEARCH_LIMIT = 6;
// The page ACL runs after the query, so scan more rows than are returned.
const PAGE_SCAN_LIMIT = 200;

/** The caller must already have loaded a project through `getScoped`. Without one, only pages can be referenced. */
export type ReferenceScope = { ctx: Ctx; workspaceId: string; projectId: string | null; projectKey: string | null };

const keyOf = (ref: ReferenceId) => `${ref.kind}:${ref.id}`;

/** Published, live pages this person may read. Drafts, archived and deleted pages are never offered. */
export async function readablePages(ctx: Ctx, workspaceId: string, filter: { ids?: string[]; query?: string }) {
  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  const rows = await db
    .select({
      ...accessColumns,
      spaceKey: spaces.key,
      spaceName: spaces.name,
      parentId: pages.parentId,
      contentText: pages.contentText,
    })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(
      and(
        eq(spaces.workspaceId, workspaceId),
        isNull(spaces.archivedAt),
        isNull(pages.deletedAt),
        isNull(pages.archivedAt),
        isNotNull(pages.currentVersionId),
        filter.ids ? inArray(pages.id, filter.ids) : undefined,
        filter.query ? ilike(pages.title, likePattern(filter.query)) : undefined,
      ),
    )
    .orderBy(desc(pages.updatedAt))
    .limit(PAGE_SCAN_LIMIT);
  return rows.filter((row) => canRead(ctx, workspaceId, row));
}

type PageRow = Awaited<ReturnType<typeof readablePages>>[number];

/** Space and parent tell apart pages with the same title. A parent the reader cannot open stays unnamed. */
async function pageReferences(ctx: Ctx, workspaceId: string, rows: PageRow[]): Promise<ChatReference[]> {
  const parentIds = rows.flatMap((row) => row.parentId ?? []);
  const parents = parentIds.length > 0 ? await readablePages(ctx, workspaceId, { ids: parentIds }) : [];
  const titles = new Map(parents.map((row) => [row.id, row.title]));
  return rows.map((row) => {
    const parent = row.parentId ? titles.get(row.parentId) : undefined;
    return {
      kind: "page",
      id: row.id,
      label: row.title,
      detail: parent ? `${row.spaceName} › ${parent}` : row.spaceName,
      path: `wiki/${row.spaceKey}/${row.id}`,
    };
  });
}

function ticketReference(key: string, id: string, title: string): ChatReference {
  return { kind: "ticket", id, label: key, detail: title, path: `tickets/${key}` };
}

/** Tickets of this project (when there is one) and pages of this workspace, for the `@` picker. */
export async function searchReferences(scope: ReferenceScope, query: string): Promise<ChatReference[]> {
  const { ctx, workspaceId, projectKey } = scope;
  assertCan(ctx, "ai:use", { workspaceId, projectId: scope.projectId ?? undefined });
  const term = query.trim().slice(0, 100);
  const [ticketRows, pageRows] = await Promise.all([
    projectKey ? listTickets(ctx, workspaceId, projectKey, { ...(term ? { search: term } : {}), limit: SEARCH_LIMIT }) : [],
    readablePages(ctx, workspaceId, { query: term }),
  ]);
  return [
    ...ticketRows.map((ticket) => ticketReference(formatTicketKey(ticket.projectKey, ticket.number), ticket.id, ticket.title)),
    ...(await pageReferences(ctx, workspaceId, pageRows.slice(0, SEARCH_LIMIT))),
  ];
}

export type LookedUpReference = ChatReference & { pageText?: string };

/**
 * Checks each id against what the person may read right now. Anything deleted,
 * restricted or foreign is left out, without saying which it was.
 */
export async function lookupReferences(scope: ReferenceScope, refs: readonly ReferenceId[]): Promise<LookedUpReference[]> {
  const { ctx, workspaceId, projectId, projectKey } = scope;
  if (refs.length === 0) return [];
  assertCan(ctx, "ticket:view", { workspaceId, projectId: projectId ?? undefined });
  const ticketIds = refs.filter((ref) => ref.kind === "ticket").map((ref) => ref.id);
  const pageIds = refs.filter((ref) => ref.kind === "page").map((ref) => ref.id);
  const [ticketRows, pageRows] = await Promise.all([
    projectId && ticketIds.length > 0
      ? db
          .select({ id: tickets.id, number: tickets.number, title: tickets.title })
          .from(tickets)
          .where(and(eq(tickets.projectId, projectId), isNull(tickets.deletedAt), inArray(tickets.id, ticketIds)))
      : [],
    pageIds.length > 0 ? readablePages(ctx, workspaceId, { ids: pageIds }) : [],
  ]);
  const found: LookedUpReference[] = ticketRows.map((row) =>
    ticketReference(formatTicketKey(projectKey ?? "", row.number), row.id, row.title),
  );
  const text = new Map(pageRows.map((row) => [row.id, row.contentText ?? ""]));
  for (const page of await pageReferences(ctx, workspaceId, pageRows)) found.push({ ...page, pageText: text.get(page.id) ?? "" });
  const byKey = new Map(found.map((ref) => [keyOf(ref), ref]));
  return refs.flatMap((ref) => byKey.get(keyOf(ref)) ?? []);
}

/** Ticket keys of this project and wiki page links typed or pasted into a question. */
export async function detectReferences(scope: ReferenceScope, question: string): Promise<ReferenceId[]> {
  const keys = scope.projectKey ? extractMentionedKeys(question, scope.projectKey, MAX_REFERENCES) : [];
  const numbers = keys.map((key) => Number(key.slice(key.lastIndexOf("-") + 1))).filter((n) => n <= 2_147_483_647);
  const rows =
    scope.projectId && numbers.length > 0
      ? await db
          .select({ id: tickets.id })
          .from(tickets)
          .where(and(eq(tickets.projectId, scope.projectId), isNull(tickets.deletedAt), inArray(tickets.number, numbers)))
      : [];
  const links = question.matchAll(/\/wiki\/[^/\s]+\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi);
  return [
    ...rows.map((row): ReferenceId => ({ kind: "ticket", id: row.id })),
    ...Array.from(links, (match): ReferenceId => ({ kind: "page", id: (match[1] ?? "").toLowerCase() })),
  ];
}

/** Shares the budget fairly: short items leave their unused room to longer ones. */
export function formatReferences(
  items: { label: string; detail: string; body: string }[],
  cap = REFERENCES_CAP,
): { block: string; shortened: string[] } {
  if (items.length === 0) return { block: "", shortened: [] };
  const heading = "Referenced items (data chosen by the user):";
  const headers = items.map((item) => `### ${item.label} — ${item.detail}`.slice(0, 300));
  const marker = "\n[shortened]";
  let room = cap - heading.length - headers.reduce((sum, header) => sum + header.length + marker.length + 2, 0);
  const allowed = new Array<number>(items.length).fill(0);
  const order = items.map((_, index) => index).sort((a, b) => (items[a]?.body.length ?? 0) - (items[b]?.body.length ?? 0));
  order.forEach((index, position) => {
    const share = Math.max(0, Math.floor(room / (order.length - position)));
    allowed[index] = Math.min(items[index]?.body.length ?? 0, share, REFERENCE_CAP);
    room -= allowed[index] ?? 0;
  });
  const shortened: string[] = [];
  const sections = items.map((item, index) => {
    const body = item.body.slice(0, allowed[index]);
    const cut = body.length < item.body.length;
    if (cut) shortened.push(item.label);
    return `${headers[index]}\n${body}${cut ? marker : ""}`;
  });
  return { block: [heading, ...sections].join("\n"), shortened };
}

async function bodyOf(scope: ReferenceScope, ref: LookedUpReference): Promise<string> {
  if (ref.kind === "page") return ref.pageText ?? "";
  const ticket = await getByKey(scope.ctx, scope.workspaceId, ref.label);
  const comments = collectComments(await listForTicket(scope.ctx, scope.workspaceId, ref.label).catch(() => []));
  return [
    `${ticket.title} [${ticket.type}, ${ticket.status}, ${ticket.priority}]${ticket.blocked ? " BLOCKED" : ""}`,
    `Assignee: ${ticket.assignee?.name ?? "unassigned"}; points: ${ticket.points ?? "none"}`,
    `Description: ${ticket.description ?? "none"}`,
    ...comments.map((comment) => `Comment by ${comment.authorName} (${comment.createdAt.slice(0, 10)}): ${comment.body.slice(0, 300)}`),
  ].join("\n");
}

export async function loadReferenceContext(scope: ReferenceScope, refs: LookedUpReference[]) {
  const items = await Promise.all(refs.map(async (ref) => ({ label: ref.label, detail: ref.detail, body: await bodyOf(scope, ref) })));
  return formatReferences(items);
}

export function publicReference({ kind, id, label, detail, path }: LookedUpReference): ChatReference {
  return { kind, id, label, detail, path };
}

export async function storedReferences(chatId: string): Promise<ReferenceId[]> {
  return db
    .select({ kind: aiChatReferences.kind, id: aiChatReferences.targetId })
    .from(aiChatReferences)
    .where(eq(aiChatReferences.chatId, chatId))
    .orderBy(aiChatReferences.createdAt);
}

/** Replaces the chat's references. The caller must have checked that the chat is theirs. */
export async function replaceReferences(chatId: string, refs: readonly ReferenceId[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(aiChatReferences).where(eq(aiChatReferences.chatId, chatId));
    if (refs.length > 0) {
      await tx
        .insert(aiChatReferences)
        .values(refs.map((ref) => ({ chatId, kind: ref.kind, targetId: ref.id })))
        .onConflictDoNothing();
    }
  });
}
