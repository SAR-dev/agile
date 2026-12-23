import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I, issueLinks as IK } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { issueTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { fireIssueLinked } from "@/lib/automations/triggers";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, roleIn } from "@/lib/permissions/can";
import { formatIssueKey } from "@/lib/utils";
import { issueByKey, splitKey } from "./lookup";
import { getByKey, writeEvent } from "./read-model";
import type { IssueDetail, LinkableIssue, LinkRelation, Tx } from "./types";

const RELATION_STORAGE: Record<LinkRelation, { source: "self" | "other"; type: "blocks" | "relates" | "duplicates" }> = {
  blocks: { source: "self", type: "blocks" },
  "is blocked by": { source: "other", type: "blocks" },
  "relates to": { source: "self", type: "relates" },
  duplicates: { source: "self", type: "duplicates" },
  "is duplicated by": { source: "other", type: "duplicates" },
};
const INVERSE_RELATION: Record<LinkRelation, LinkRelation> = {
  blocks: "is blocked by",
  "is blocked by": "blocks",
  "relates to": "relates to",
  duplicates: "is duplicated by",
  "is duplicated by": "duplicates",
};

type LinkTarget = { id: string; projectId: string; projectKey: string; number: number; title: string };

/** Whether `toId` can be reached from `fromId` by following `blocks` links. UNION makes it stop on loops already stored. */
async function blocksPathExists(tx: Tx, fromId: string, toId: string): Promise<boolean> {
  const result = await tx.execute(sql`
    with recursive downstream(id) as (
      select ${fromId}::uuid
      union
      select l.target_issue_id from issue_links l join downstream d on l.source_issue_id = d.id where l.type = 'blocks'
    )
    select 1 from downstream where id = ${toId}::uuid limit 1
  `);
  return result.rows.length > 0;
}

async function issueInWorkspace(q: Tx | typeof db, workspaceId: string, match: { id: string } | { key: string }): Promise<LinkTarget> {
  const conditions = [eq(P.workspaceId, workspaceId), isNull(I.deletedAt)];
  if ("id" in match) conditions.push(eq(I.id, match.id));
  else {
    const { projectKey, number } = splitKey(match.key);
    conditions.push(eq(P.key, projectKey), eq(I.number, number));
  }
  const row = await one(
    q
      .select({ id: I.id, projectId: P.id, projectKey: P.key, number: I.number, title: I.title })
      .from(I)
      .innerJoin(P, eq(I.projectId, P.id))
      .where(and(...conditions))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Issue not found");
  return row;
}

export async function linkIssue(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  targetKey: string,
  relation: LinkRelation,
): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const storage = RELATION_STORAGE[relation];
  await db.transaction(async (tx) => {
    const target = await issueInWorkspace(tx, workspaceId, { key: targetKey });
    assertCan(ctx, "issue:view", { workspaceId, projectId: target.projectId });
    if (target.id === issue.id) throw new ValidationError("An issue cannot link to itself", { targetKey: "invalid" });
    // The DB keeps relates rows canonical: the lower id is the source.
    let sourceId = storage.source === "self" ? issue.id : target.id;
    let targetId = storage.source === "self" ? target.id : issue.id;
    if (storage.type === "relates" && sourceId > targetId) [sourceId, targetId] = [targetId, sourceId];
    // One blocks link at a time per workspace, so two concurrent inserts cannot close a loop between them.
    if (storage.type === "blocks") await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`blocks-links:${workspaceId}`}))`);
    const forward = await one(
      tx
        .select({ id: IK.id })
        .from(IK)
        .where(and(eq(IK.sourceIssueId, sourceId), eq(IK.targetIssueId, targetId), eq(IK.type, storage.type)))
        .limit(1),
    );
    if (forward) throw new ValidationError("These issues are already linked", { targetKey: "invalid" });
    const backward = await one(
      tx
        .select({ id: IK.id })
        .from(IK)
        .where(and(eq(IK.sourceIssueId, targetId), eq(IK.targetIssueId, sourceId), eq(IK.type, storage.type)))
        .limit(1),
    );
    if (backward) {
      throw new ValidationError(
        storage.type === "relates" ? "These issues are already linked" : "The opposite link already exists; remove it first",
        { targetKey: "invalid" },
      );
    }
    // Links of deleted issues count too: restoring one must not bring a loop back.
    if (storage.type === "blocks" && (await blocksPathExists(tx, targetId, sourceId))) {
      throw new ValidationError({ key: "linkCycle" }, { targetKey: "invalid" });
    }
    const [insertedLink] = await tx
      .insert(IK)
      .values({ sourceIssueId: sourceId, targetIssueId: targetId, type: storage.type, createdBy: ctx.userId })
      .onConflictDoNothing()
      .returning({ id: IK.id });
    if (!insertedLink) {
      // A concurrent insert landed first (or the opposite direction did):
      // report it with the same messages as the pre-checks above.
      const opposite = await one(
        tx
          .select({ id: IK.id })
          .from(IK)
          .where(and(eq(IK.sourceIssueId, targetId), eq(IK.targetIssueId, sourceId), eq(IK.type, storage.type)))
          .limit(1),
      );
      throw new ValidationError(
        opposite && storage.type !== "relates" ? "The opposite link already exists; remove it first" : "These issues are already linked",
        { targetKey: "invalid" },
      );
    }
    await writeEvent(tx, issue.id, ctx.userId, "link_added", { issueKey: formatIssueKey(target.projectKey, target.number), relation });
    await writeEvent(tx, target.id, ctx.userId, "link_added", {
      issueKey: formatIssueKey(project.key, issue.number),
      relation: INVERSE_RELATION[relation],
    });
  });
  const detail = await getByKey(ctx, workspaceId, key);
  return (await fireIssueLinked(workspaceId, detail, ctx.userId)) ? getByKey(ctx, workspaceId, key) : detail;
}

export async function unlinkIssue(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  targetId: string,
  relation: LinkRelation,
): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const storage = RELATION_STORAGE[relation];
  const target = await issueInWorkspace(db, workspaceId, { id: targetId });
  assertCan(ctx, "issue:view", { workspaceId, projectId: target.projectId });
  if (target.id === issue.id) throw new ValidationError("An issue cannot link to itself", { targetId: "invalid" });
  const sourceId = storage.source === "self" ? issue.id : target.id;
  const targetLinkId = storage.source === "self" ? target.id : issue.id;
  const conditions =
    storage.type === "relates"
      ? and(
          or(
            and(eq(IK.sourceIssueId, issue.id), eq(IK.targetIssueId, target.id)),
            and(eq(IK.sourceIssueId, target.id), eq(IK.targetIssueId, issue.id)),
          ),
          eq(IK.type, "relates"),
        )
      : and(eq(IK.sourceIssueId, sourceId), eq(IK.targetIssueId, targetLinkId), eq(IK.type, storage.type));
  const row = await one(db.select({ id: IK.id }).from(IK).where(conditions).limit(1));
  if (!row) throw new NotFoundError("Link not found");
  await db.transaction(async (tx) => {
    await tx.delete(IK).where(eq(IK.id, row.id));
    await writeEvent(tx, issue.id, ctx.userId, "link_removed", { issueKey: formatIssueKey(target.projectKey, target.number), relation });
    await writeEvent(tx, target.id, ctx.userId, "link_removed", {
      issueKey: formatIssueKey(project.key, issue.number),
      relation: INVERSE_RELATION[relation],
    });
  });
  return getByKey(ctx, workspaceId, key);
}

/** Workspace-scoped search for the "link issue" dialog; newest first. */
export async function searchIssues(ctx: Ctx, workspaceId: string, query: string, limit = 20): Promise<LinkableIssue[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const term = query.trim();
  return db
    .select({
      id: I.id,
      projectKey: P.key,
      number: I.number,
      title: I.title,
      status: ST.key,
      statusName: ST.name,
      category: ST.category,
      type: IT.key,
      typeName: IT.name,
      typeColor: IT.color,
    })
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .innerJoin(IT, eq(IT.id, I.typeId))
    .where(
      and(
        eq(P.workspaceId, workspaceId),
        isNull(I.deletedAt),
        roleIn(ctx, workspaceId) !== "owner"
          ? sql`(not exists (select 1 from "project_members" r where r.project_id = ${I.projectId}) or exists (select 1 from "project_members" pm where pm.project_id = ${I.projectId} and pm.user_id = ${ctx.userId}))`
          : undefined,
        term ? or(ilike(I.title, `%${term}%`), ilike(sql`${P.key} || '-' || ${I.number}::text`, `%${term}%`)) : undefined,
      ),
    )
    .orderBy(desc(I.updatedAt))
    .limit(Math.min(Math.max(limit, 1), 50));
}
