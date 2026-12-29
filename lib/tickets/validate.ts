import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { users } from "@/db/schema/identity";
import { labels as L, projectComponents as PC, projectReleases as PR } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { ticketTypes as IT, memberships as M } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { ValidationError } from "@/lib/errors";
import type { ParentRule } from "@/lib/workspaces/ticket-types";
import type { Tx } from "./types";
import { projectViewerIds } from "./viewers";

/** Most ancestors a ticket may have; the `tickets_validate_parent` trigger enforces the same number. */
const MAX_PARENT_DEPTH = 20;

export function plainText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(plainText).filter(Boolean).join(" ");
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (record.type === "mention") {
      const name = (record.attrs as { name?: unknown } | undefined)?.name;
      return typeof name === "string" && name ? `@${name}` : "";
    }
    if (record.type === "ticket") {
      const attrs = record.attrs as { projectKey?: unknown; number?: unknown } | undefined;
      return typeof attrs?.projectKey === "string" && typeof attrs?.number === "number" ? `${attrs.projectKey}-${attrs.number}` : "";
    }
    return [typeof record.text === "string" ? record.text : "", Array.isArray(record.content) ? plainText(record.content) : ""]
      .filter(Boolean)
      .join(" ");
  }
  return "";
}

export function descriptionValues(input: { description?: string | null; descriptionJson?: Record<string, unknown> | null }) {
  const descriptionJson = input.descriptionJson === undefined ? null : input.descriptionJson;
  return {
    descriptionJson,
    descriptionText: input.description === undefined ? (descriptionJson ? plainText(descriptionJson) : null) : input.description,
  };
}

export async function validateLabels(tx: Tx, labelIds: string[], projectId: string) {
  const unique = [...new Set(labelIds)];
  if (unique.length === 0) return;
  const rows = await tx
    .select({ id: L.id })
    .from(L)
    .where(and(inArray(L.id, unique), eq(L.projectId, projectId)));
  if (rows.length !== unique.length) throw new ValidationError("Labels must belong to the ticket's project", { labelIds: "invalid" });
}

export async function validateParent(
  tx: Tx,
  type: { key: string; name: string; parentRule: ParentRule },
  parentId: string | null,
  projectId: string,
  currentId?: string,
) {
  if (type.parentRule === "none" && parentId) {
    throw new ValidationError(`${type.name} cannot have a parent`, { parentId: "invalid" });
  }
  if (type.parentRule === "subtask" && !parentId) {
    throw new ValidationError(`${type.name} needs a parent`, { parentId: "required" });
  }
  if (type.parentRule === "none" || !parentId) return;
  if (parentId === currentId) throw new ValidationError("An ticket cannot be its own parent", { parentId: "invalid" });
  const parent = await one(
    tx
      .select({ typeId: I.typeId, projectId: I.projectId })
      .from(I)
      .where(and(eq(I.id, parentId), isNull(I.deletedAt)))
      .limit(1),
  );
  if (!parent || parent.projectId !== projectId) throw new ValidationError("Parent must be in the same project", { parentId: "invalid" });
  const expected: ParentRule | null = type.parentRule === "subtask" ? "epic_child" : type.parentRule === "epic_child" ? "none" : null;
  if (expected) {
    const [parentType] = await tx
      .select({ parentRule: IT.parentRule })
      .from(IT)
      .where(eq(IT.id, parent.typeId ?? ""))
      .limit(1);
    if (!parentType || parentType.parentRule !== expected) {
      throw new ValidationError("Invalid parent type for this ticket", { parentId: "invalid" });
    }
  }
  let cursor: string | null = parentId;
  let ancestors = 0;
  while (cursor) {
    if (cursor === currentId) throw new ValidationError("Parent cycle detected", { parentId: "invalid" });
    ancestors += 1;
    if (ancestors > MAX_PARENT_DEPTH) break;
    const [ancestor] = await tx.select({ parentId: I.parentId }).from(I).where(eq(I.id, cursor)).limit(1);
    cursor = ancestor?.parentId ?? null;
  }
  // The ticket brings its own subtree with it.
  if (ancestors + (currentId ? await subtreeHeight(tx, currentId) : 0) > MAX_PARENT_DEPTH) {
    throw new ValidationError("The parent chain is too deep", { parentId: "invalid" });
  }
}

/** Levels of descendants below a ticket, counted up to one past the limit. */
async function subtreeHeight(tx: Tx, ticketId: string): Promise<number> {
  const result = await tx.execute(sql`
    with recursive below(id, depth) as (
      select ${ticketId}::uuid, 0
      union
      select child.id, below.depth + 1 from "tickets" child join below on child.parent_id = below.id
      where below.depth <= ${MAX_PARENT_DEPTH}
    )
    select coalesce(max(depth), 0)::int as height from below
  `);
  return (result as unknown as { rows: { height: number }[] }).rows[0]?.height ?? 0;
}

/** Live children must still be allowed under their parent's new type. Call under the hierarchy lock. */
export async function validateChildren(tx: Tx, type: { name: string; parentRule: ParentRule }, ticketId: string) {
  const children = await tx
    .select({ parentRule: IT.parentRule })
    .from(I)
    .innerJoin(IT, eq(IT.id, I.typeId))
    .where(and(eq(I.parentId, ticketId), isNull(I.deletedAt)));
  const invalid = children.some(
    (child) =>
      (child.parentRule === "subtask" && type.parentRule !== "epic_child") ||
      (child.parentRule === "epic_child" && type.parentRule !== "none"),
  );
  if (invalid) {
    throw new ValidationError(`This ticket has children that a ${type.name} cannot hold; move them first`, { type: "invalid" });
  }
}

/** A person's standing as an assignee: "active" is the only one a ticket can newly be given to. */
export async function assigneeStatus(
  tx: Pick<Tx, "select">,
  workspaceId: string,
  userId: string,
): Promise<"active" | "deactivated" | "not_member"> {
  const member = await one(
    tx
      .select({ deactivatedAt: users.deactivatedAt })
      .from(M)
      .innerJoin(users, eq(users.id, M.userId))
      .where(and(eq(M.workspaceId, workspaceId), eq(M.userId, userId)))
      .limit(1),
  );
  if (!member) return "not_member";
  return member.deactivatedAt ? "deactivated" : "active";
}

export async function validateRefs(
  tx: Tx,
  input: {
    assigneeId?: string | null;
    sprintId?: string | null;
    releaseId?: string | null;
    componentId?: string | null;
    watcherIds?: string[];
  },
  projectId: string,
  workspaceId: string,
) {
  if (input.assigneeId) {
    const status = await assigneeStatus(tx, workspaceId, input.assigneeId);
    if (status === "not_member") throw new ValidationError("Assignee must be a workspace member", { assigneeId: "invalid" });
    if (status === "deactivated") {
      throw new ValidationError({ key: "tickets.assigneeDeactivated" }, { assigneeId: "deactivated" });
    }
  }
  if (input.sprintId) {
    const sprint = await one(
      tx
        .select({ state: S.state })
        .from(S)
        .where(and(eq(S.id, input.sprintId), eq(S.projectId, projectId)))
        .limit(1)
        // Holds off a concurrent completion until this write commits.
        .for("share"),
    );
    if (!sprint) throw new ValidationError("Sprint must belong to the project", { sprintId: "invalid" });
    // Planned sprints are valid targets: that is how a sprint gets planned.
    if (sprint.state === "completed") throw new ValidationError("A completed sprint cannot receive tickets", { sprintId: "invalid" });
  }
  if (input.releaseId) {
    const release = await one(
      tx
        .select({ id: PR.id })
        .from(PR)
        .where(and(eq(PR.id, input.releaseId), eq(PR.projectId, projectId)))
        .limit(1),
    );
    if (!release) throw new ValidationError("Release must belong to the project", { releaseId: "invalid" });
  }
  if (input.componentId) {
    const component = await one(
      tx
        .select({ id: PC.id })
        .from(PC)
        .where(and(eq(PC.id, input.componentId), eq(PC.projectId, projectId)))
        .limit(1),
    );
    if (!component) throw new ValidationError("Component must belong to the project", { componentId: "invalid" });
  }
  if (input.watcherIds && input.watcherIds.length > 0) {
    const members = await tx
      .select({ userId: M.userId })
      .from(M)
      .where(and(eq(M.workspaceId, workspaceId), inArray(M.userId, input.watcherIds)));
    if (members.length !== new Set(input.watcherIds).size) {
      throw new ValidationError("Watchers must be workspace members", { watcherIds: "invalid" });
    }
    const visible = await projectViewerIds(tx, workspaceId, projectId, input.watcherIds);
    if (visible.length !== new Set(input.watcherIds).size) {
      throw new ValidationError("Watchers must be able to view the project", { watcherIds: "invalid" });
    }
  }
}
