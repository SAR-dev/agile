import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { formatTicketKey, parseTicketKey } from "@/lib/utils";
import type { UpdateTicketInput } from "./schemas";
import { update } from "./update";

/** Fields a bulk operation may change (A5); mirrors the editable subset of UpdateTicketInput. */
export type BulkTicketChange = {
  status?: string;
  assigneeId?: string | null;
  priority?: "highest" | "high" | "medium" | "low" | "lowest";
  sprintId?: string | null;
  releaseId?: string | null;
  componentId?: string | null;
  dueDate?: string | null;
  labelIds?: string[];
  customFields?: Record<string, unknown>;
};

export type BulkTicketResult = {
  key: string;
  status: "success" | "failed";
  /** Stable failure code/internal message for the client to localize or show. */
  message: string;
  /** The refusal's field codes (as in the REST error), for a localized reason. */
  fields?: Record<string, string>;
};

const CHANGE_KEYS = [
  "status",
  "assigneeId",
  "priority",
  "sprintId",
  "releaseId",
  "componentId",
  "dueDate",
  "labelIds",
  "customFields",
] as const;

/** Known app errors keep their message; anything unexpected (SQL, runtime) is reported generically. */
function bulkFailureMessage(error: unknown): string {
  if (error instanceof NotFoundError) return "not_found";
  if (error instanceof ForbiddenError || error instanceof ValidationError || error instanceof ConflictError) return error.message;
  return "failed";
}

/**
 * Server bulk endpoint core (A5): applies one change to many tickets of a
 * single project, one by one through the normal `update()` path (so sprint
 * history, events, automations and notifications all behave as for manual
 * edits). Each ticket reports its own result — failures never abort the batch.
 */
export async function bulkUpdateTickets(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  keys: readonly string[],
  change: BulkTicketChange,
): Promise<BulkTicketResult[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "ticket:edit", { workspaceId, projectId: project.id });
  if (!CHANGE_KEYS.some((key) => change[key] !== undefined)) {
    throw new ValidationError("Choose at least one field to change", { change: "required" });
  }

  const seen = new Set<string>();
  const results: BulkTicketResult[] = [];
  for (const rawKey of keys) {
    const key = rawKey.trim().toUpperCase();
    if (seen.has(key)) {
      results.push({ key, status: "failed", message: "duplicate" });
      continue;
    }
    seen.add(key);
    const parsed = parseTicketKey(key);
    if (!parsed || parsed.projectKey !== project.key) {
      results.push({ key, status: "failed", message: "wrong_project" });
      continue;
    }
    try {
      const updateInput: Omit<UpdateTicketInput, "workspaceId" | "key"> = { ...change };
      await update(ctx, workspaceId, formatTicketKey(parsed.projectKey, parsed.number), updateInput);
      results.push({ key, status: "success", message: "applied" });
    } catch (error) {
      results.push({
        key,
        status: "failed",
        message: bulkFailureMessage(error),
        ...(error instanceof ValidationError && Object.keys(error.fields).length > 0 ? { fields: error.fields } : {}),
      });
    }
  }
  return results;
}
