import { todoSourceType } from "@/db/schema/enums";
import type { todos } from "@/db/schema/todos";
import type { Ctx } from "@/lib/permissions/can";
import { loadSources } from "./sources";

type Source = Pick<typeof todos.$inferSelect, "sourceType" | "sourceId">;

/**
 * Drops items whose source was deleted or is out of the caller's reach: the generated
 * text holds the source's title. One query per source type, never one per item.
 */
export async function filterVisibleTodos<T extends Source>(ctx: Ctx, workspaceId: string, rows: T[]): Promise<T[]> {
  const found = await Promise.all(
    todoSourceType.enumValues.map((type) =>
      loadSources(
        ctx,
        workspaceId,
        type,
        rows.flatMap((row) => (row.sourceType === type && row.sourceId ? [row.sourceId] : [])),
      ),
    ),
  );
  const visible = new Set(found.flat().map((source) => source.id));
  return rows.filter((row) => row.sourceId === null || visible.has(row.sourceId));
}
