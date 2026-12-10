import { and, eq, inArray, isNull } from "drizzle-orm";
import { issues as I } from "@/db/schema/issues";
import { labels as L } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { memberships as M } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { ValidationError } from "@/lib/errors";
import type { Row, Tx } from "./types";

export function plainText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(plainText).filter(Boolean).join(" ");
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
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
  if (rows.length !== unique.length) throw new ValidationError("Labels must belong to the issue's project", { labelIds: "invalid" });
}

export async function validateParent(tx: Tx, type: Row["type"], parentId: string | null, projectId: string, currentId?: string) {
  if (type === "epic" && parentId) throw new ValidationError("An epic cannot have a parent", { parentId: "invalid" });
  if (type === "subtask" && !parentId) throw new ValidationError("A subtask needs a parent", { parentId: "required" });
  if (type === "epic" || !parentId) return;
  if (parentId === currentId) throw new ValidationError("An issue cannot be its own parent", { parentId: "invalid" });
  const parent = await one(
    tx
      .select({ type: I.type, projectId: I.projectId })
      .from(I)
      .where(and(eq(I.id, parentId), isNull(I.deletedAt)))
      .limit(1),
  );
  if (!parent || parent.projectId !== projectId) throw new ValidationError("Parent must be in the same project", { parentId: "invalid" });
  const valid = type === "subtask" ? ["story", "task", "bug"].includes(parent.type) : parent.type === "epic";
  if (!valid) throw new ValidationError("Invalid parent type for this issue", { parentId: "invalid" });
  let cursor: string | null = parentId;
  for (let depth = 0; cursor && depth < 20; depth += 1) {
    if (cursor === currentId) throw new ValidationError("Parent cycle detected", { parentId: "invalid" });
    const [ancestor] = await tx.select({ parentId: I.parentId }).from(I).where(eq(I.id, cursor)).limit(1);
    cursor = ancestor?.parentId ?? null;
  }
}

export async function validateRefs(
  tx: Tx,
  input: { assigneeId?: string | null; sprintId?: string | null },
  projectId: string,
  workspaceId: string,
) {
  if (input.assigneeId) {
    const member = await one(
      tx
        .select({ userId: M.userId })
        .from(M)
        .where(and(eq(M.workspaceId, workspaceId), eq(M.userId, input.assigneeId)))
        .limit(1),
    );
    if (!member) throw new ValidationError("Assignee must be a workspace member", { assigneeId: "invalid" });
  }
  if (input.sprintId) {
    const sprint = await one(
      tx
        .select({ id: S.id })
        .from(S)
        .where(and(eq(S.id, input.sprintId), eq(S.projectId, projectId)))
        .limit(1),
    );
    if (!sprint) throw new ValidationError("Sprint must belong to the project", { sprintId: "invalid" });
  }
}
