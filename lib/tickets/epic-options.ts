import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { tickets as I } from "@/db/schema/tickets";
import { ticketTypes as IT } from "@/db/schema/workspaces";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { formatTicketKey } from "@/lib/utils";

/** `value` is what the URL and saved views carry; see `epicOptions`. */
export type EpicOption = { id: string; value: string; label: string };

/**
 * A title is kept as the value while it is unique, so existing links and saved
 * views (the board filters by title) keep working. Epics sharing a title use
 * their id, so each can still be picked on its own.
 */
export function epicOptions(projectKey: string, epics: { id: string; number: number; title: string }[]): EpicOption[] {
  const uses = new Map<string, number>();
  for (const epic of epics) uses.set(epic.title, (uses.get(epic.title) ?? 0) + 1);
  return epics.map((epic) => ({
    id: epic.id,
    value: uses.get(epic.title) === 1 ? epic.title : epic.id,
    label: `${formatTicketKey(projectKey, epic.number)} ${epic.title}`,
  }));
}

/** The option a URL value names, by id or title. Unknown values are ignored, like other stale filters. */
export function findEpicOption(options: EpicOption[], epics: { id: string; title: string }[], value: string | undefined) {
  if (!value) return undefined;
  const id = epics.find((epic) => epic.id === value)?.id ?? epics.find((epic) => epic.title === value)?.id;
  return options.find((option) => option.id === id);
}

/** Every live epic of one project (ticket types that take no parent), oldest first. */
export async function listEpics(ctx: Ctx, workspaceId: string, projectKey: string) {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "ticket:view", { workspaceId, projectId: project.id });
  return db
    .select({ id: I.id, number: I.number, title: I.title })
    .from(I)
    .innerJoin(IT, eq(IT.id, I.typeId))
    .where(and(eq(I.projectId, project.id), eq(IT.parentRule, "none"), isNull(I.deletedAt), eq(I.inTriage, false)))
    .orderBy(asc(I.number));
}
