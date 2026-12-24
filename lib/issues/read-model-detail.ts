import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { comments as C } from "@/db/schema/comments";
import { users as U } from "@/db/schema/identity";
import { issueChecklistItems as CI, issues as I, issueEvents as IE, issueLinks as IK, issueWatchers as IW } from "@/db/schema/issues";
import { meetingActionItems, meetings as meetingsTable } from "@/db/schema/meetings";
import { labels as LB, projects as P, projectComponents as PC, projectReleases as PR } from "@/db/schema/projects";
import { sprints as SP } from "@/db/schema/sprints";
import { NotFoundError } from "@/lib/errors";
import { type Ctx, roleIn } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { readCustomValues } from "@/lib/projects/fields";
import { formatIssueKey } from "@/lib/utils";
import { EVENT_WINDOW, type EventRefKind, eventRefs } from "./event-refs";
import { issueByKey } from "./lookup";
import { toSummaries } from "./read-model-context";
import type { DetailRow, EventType, IssueDetail, IssueEvent, Tx } from "./types";
import { DETAIL } from "./types";

/** Issue detail assembly (full page + side sheet share this read path). */

const EVENT_PAGE = 100;

/** Names for every record the events point at, in one query per kind, so old events read correctly too. */
async function namesFor(refs: { kind: EventRefKind; id: string }[]): Promise<Map<string, string>> {
  const ids = (kind: EventRefKind) => [...new Set(refs.filter((ref) => ref.kind === kind).map((ref) => ref.id))];
  const [users, sprintRows, releaseRows, componentRows, labelRows, issueRows, commentRows] = await Promise.all([
    ids("user").length
      ? db
          .select({ id: U.id, name: U.name })
          .from(U)
          .where(inArray(U.id, ids("user")))
      : [],
    ids("sprint").length
      ? db
          .select({ id: SP.id, name: SP.name })
          .from(SP)
          .where(inArray(SP.id, ids("sprint")))
      : [],
    ids("release").length
      ? db
          .select({ id: PR.id, name: PR.name })
          .from(PR)
          .where(inArray(PR.id, ids("release")))
      : [],
    ids("component").length
      ? db
          .select({ id: PC.id, name: PC.name })
          .from(PC)
          .where(inArray(PC.id, ids("component")))
      : [],
    ids("label").length
      ? db
          .select({ id: LB.id, name: LB.name })
          .from(LB)
          .where(inArray(LB.id, ids("label")))
      : [],
    ids("issue").length
      ? db
          .select({ id: I.id, key: P.key, number: I.number })
          .from(I)
          .innerJoin(P, eq(I.projectId, P.id))
          .where(inArray(I.id, ids("issue")))
      : [],
    // Read now, not stored in the event, so an edit shows and a deletion leaves no excerpt behind.
    ids("comment").length
      ? db
          .select({ id: C.id, bodyText: C.bodyText })
          .from(C)
          .where(and(inArray(C.id, ids("comment")), isNull(C.deletedAt)))
      : [],
  ]);
  const names = new Map<string, string>();
  for (const row of [...users, ...sprintRows, ...releaseRows, ...componentRows, ...labelRows]) names.set(row.id, row.name);
  for (const row of issueRows) names.set(row.id, formatIssueKey(row.key, row.number));
  for (const row of commentRows) names.set(row.id, row.bodyText.trim().slice(0, 200));
  return names;
}

/** Newest-first events, at most `limit`, starting after the event id `before`; `hasMore` says whether older ones exist. */
async function eventsFor(
  issueId: string,
  options: { before?: string; limit?: number } = {},
): Promise<{ events: IssueEvent[]; hasMore: boolean }> {
  const limit = options.limit ?? EVENT_WINDOW;
  const rows = await db
    .select({
      id: IE.id,
      actorId: IE.actorId,
      name: U.name,
      avatarKey: U.avatarKey,
      type: IE.type,
      payload: IE.payload,
      createdAt: IE.createdAt,
    })
    .from(IE)
    .innerJoin(U, eq(IE.actorId, U.id))
    .where(and(eq(IE.issueId, issueId), options.before ? lt(IE.id, Number(options.before)) : undefined))
    .orderBy(desc(IE.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const names = await namesFor(page.flatMap((row) => eventRefs(row.type, row.payload)));
  const events = page.map((row): IssueEvent => {
    const resolved: Record<string, string> = {};
    for (const ref of eventRefs(row.type, row.payload)) {
      const name = names.get(ref.id);
      // An image-only comment has an empty excerpt; only a missing one means the comment is gone.
      if (name !== undefined) resolved[ref.id] = name;
    }
    return {
      id: String(row.id),
      actor: { id: row.actorId, name: row.name, avatarUrl: avatarUrlFor({ id: row.actorId, avatarKey: row.avatarKey }) },
      type: row.type === "field_changed" && row.payload.field === "deleted" ? "deleted" : row.type,
      payload: row.payload,
      createdAt: row.createdAt.toISOString(),
      names: resolved,
    };
  });
  return { events, hasMore: rows.length > limit };
}

export async function writeEvent(tx: Tx, issueId: string, actorId: string, type: EventType, payload: Record<string, unknown>) {
  await tx.insert(IE).values({ issueId, actorId, type, payload });
}

export async function buildDetail(ctx: Ctx, workspaceId: string, issue: DetailRow): Promise<IssueDetail> {
  const [children, links] = await Promise.all([
    db
      .select(DETAIL)
      .from(I)
      .where(and(eq(I.parentId, issue.id), isNull(I.deletedAt)))
      .orderBy(asc(I.rank), asc(I.createdAt), asc(I.id)),
    db
      .select({ type: IK.type, source: IK.sourceIssueId, target: IK.targetIssueId })
      .from(IK)
      .where(or(eq(IK.sourceIssueId, issue.id), eq(IK.targetIssueId, issue.id)))
      .orderBy(IK.id),
  ]);
  const linkedIds = [...new Set(links.map((link) => (link.source === issue.id ? link.target : link.source)))];
  const linkedRows = linkedIds.length
    ? await db
        .select(DETAIL)
        .from(I)
        .innerJoin(P, eq(I.projectId, P.id))
        .where(
          and(
            inArray(I.id, linkedIds),
            eq(P.workspaceId, workspaceId),
            isNull(I.deletedAt),
            // Linked issues in restricted projects stay hidden from unlisted members.
            roleIn(ctx, workspaceId) !== "owner"
              ? sql`(not exists (select 1 from "project_members" r where r.project_id = ${I.projectId}) or exists (select 1 from "project_members" pm where pm.project_id = ${I.projectId} and pm.user_id = ${ctx.userId}))`
              : undefined,
          ),
        )
    : [];
  const [summaries, watchers, watching, parents, checklist] = await Promise.all([
    toSummaries([issue, ...children, ...linkedRows]),
    db
      .select({ id: U.id, name: U.name, avatarKey: U.avatarKey, reason: IW.reason })
      .from(IW)
      .innerJoin(U, eq(IW.userId, U.id))
      .where(eq(IW.issueId, issue.id)),
    db
      .select({ userId: IW.userId })
      .from(IW)
      .where(and(eq(IW.issueId, issue.id), eq(IW.userId, ctx.userId))),
    issue.parentId
      ? db.select({ key: P.key, number: I.number }).from(I).innerJoin(P, eq(I.projectId, P.id)).where(eq(I.id, issue.parentId)).limit(1)
      : Promise.resolve([]),
    db
      .select({ id: CI.id, label: CI.label, done: CI.done })
      .from(CI)
      .where(eq(CI.issueId, issue.id))
      .orderBy(asc(CI.rank), asc(CI.createdAt), asc(CI.id)),
  ]);
  const summary = summaries[0];
  if (!summary) throw new NotFoundError("Issue not found");
  const [fromMeeting] = await db
    .select({ id: meetingsTable.id, title: meetingsTable.title, archivedAt: meetingsTable.archivedAt })
    .from(meetingActionItems)
    .innerJoin(meetingsTable, eq(meetingActionItems.meetingId, meetingsTable.id))
    .where(eq(meetingActionItems.issueId, issue.id))
    .orderBy(desc(meetingActionItems.createdAt))
    .limit(1);
  const childrenSummaries = summaries.slice(1, 1 + children.length);
  const linkedById = new Map(summaries.slice(1 + children.length).map((item) => [item.id, item]));
  return {
    ...summary,
    description: issue.descriptionText ?? "",
    descriptionJson: issue.descriptionJson ?? null,
    customFields: (await readCustomValues([issue.id])).get(issue.id) ?? {},
    resolvedAt: issue.resolvedAt ? issue.resolvedAt.toISOString() : null,
    triagedAt: issue.triagedAt ? issue.triagedAt.toISOString() : null,
    dueDate: issue.dueDate,
    startDate: issue.startDate,
    meeting: fromMeeting ? { id: fromMeeting.id, title: fromMeeting.title, archived: fromMeeting.archivedAt !== null } : null,
    parentKey: parents[0] ? formatIssueKey(parents[0].key, parents[0].number) : null,
    watchers: watchers.map((row) => ({ id: row.id, name: row.name, avatarUrl: avatarUrlFor(row), reason: row.reason })),
    watching: watching.length > 0,
    checklist: checklist.map((row) => ({ id: row.id, label: row.label, done: row.done })),
    events: (await eventsFor(issue.id)).events,
    children: childrenSummaries,
    linked: links.flatMap((link) => {
      const linked = linkedById.get(link.source === issue.id ? link.target : link.source);
      if (!linked) return [];
      const type =
        link.source === issue.id
          ? link.type === "relates"
            ? "relates to"
            : link.type
          : link.type === "blocks"
            ? "is blocked by"
            : link.type === "duplicates"
              ? "is duplicated by"
              : "relates to";
      return [{ type, issue: linked }];
    }),
  };
}

export async function getByKey(ctx: Ctx, workspaceId: string, key: string): Promise<IssueDetail> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  return buildDetail(ctx, workspaceId, issue);
}

export async function listEvents(ctx: Ctx, workspaceId: string, key: string): Promise<IssueEvent[]> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  return (await eventsFor(issue.id)).events;
}

/** One page of activity older than the event id `before`, for the Activity tab's `Show older`. */
export async function listEventsPage(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  before: string,
): Promise<{ events: IssueEvent[]; hasMore: boolean }> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  return eventsFor(issue.id, { before, limit: EVENT_PAGE });
}
