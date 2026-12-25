import { z } from "zod";
import { projectKeySchema } from "@/lib/projects/schemas";
import { descriptionJsonSchema } from "@/lib/tickets/description";
import type { TicketFilters } from "@/lib/tickets/types";

const dateField = z.iso
  .date()
  .refine((value) => {
    const year = Number(value.slice(0, 4));
    return year >= 1900 && year <= 2999;
  }, "Due date must be a plausible year")
  .nullable();

const ticketBodyFields = {
  title: z.string().min(1).max(255),
  type: z.string().min(1).max(64),
  priority: z.enum(["highest", "high", "medium", "low", "lowest"]),
  status: z.string().min(1).max(64),
  assigneeId: z.uuid().nullable(),
  parentId: z.uuid().nullable(),
  sprintId: z.uuid().nullable(),
  releaseId: z.uuid().nullable(),
  componentId: z.uuid().nullable(),
  labelIds: z.array(z.uuid()),
  estimate: z.number().finite().min(0).max(99999),
  rank: z.string().min(1).max(64),
  startDate: dateField,
  dueDate: dateField,
  customFields: z.record(z.uuid(), z.unknown()),
  description: z.string().max(20000).nullable(),
  descriptionJson: descriptionJsonSchema.nullable(),
};

export const createTicketBodySchema = z.object(ticketBodyFields).partial().extend({ title: ticketBodyFields.title });
export const updateTicketBodySchema = z.object(ticketBodyFields).partial().extend({
  /** Hand-confirm a Done move past open blockers; project leads/owners only (enforced blocking). */
  confirmBlocked: z.boolean().optional(),
});
export const setStatusBodySchema = z.object({
  status: z.string().min(1).max(64),
  /** Hand-confirm a Done move past open blockers; project leads/owners only (enforced blocking). */
  confirmBlocked: z.boolean().optional(),
});

export const createProjectBodySchema = z.object({
  key: projectKeySchema,
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  leadId: z.uuid().nullable().optional(),
});

export const createSprintBodySchema = z.object({
  name: z.string().min(1).max(120),
  goal: z.string().max(2000).nullable().optional(),
  startDate: dateField.optional(),
  endDate: dateField.optional(),
});

export const completeSprintBodySchema = z.object({
  destination: z.enum(["backlog", "next_sprint", "new_sprint"]),
  nextSprintId: z.uuid().optional(),
  newSprintName: z.string().min(1).max(120).optional(),
});

export const createTokenBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(["read", "write"])).min(1),
});

/** Server-action inputs for the token settings UI (slug-based, like other workspace actions). */
export const slugSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const createTokenActionSchema = createTokenBodySchema.extend({ slug: slugSchema });
export const tokenTargetActionSchema = z.object({ slug: slugSchema, id: z.uuid() });

/**
 * Parses the tickets-list query string into the resolved filter model.
 * Unknown params are ignored; `assignee=me` resolves against the token owner
 * (the caller passes the resolved user id via `currentUserId`).
 */
export function ticketFiltersFromParams(params: URLSearchParams, currentUserId: string): TicketFilters {
  const get = (name: string) => params.get(name) || undefined;
  const category = get("category");
  const assignee = get("assignee");
  return {
    search: get("search") ?? get("q"),
    status: get("status"),
    category: category === "todo" || category === "doing" || category === "done" ? category : undefined,
    openOnly: get("open") === "1",
    type: get("type"),
    assigneeId: assignee === "me" ? currentUserId : assignee,
    unassigned: assignee === "none",
    sprintId: get("sprint"),
    sprintState: (["planned", "active", "completed"] as const).find((state) => state === get("sprintState")),
    releaseId: get("release"),
    componentId: get("component"),
    parentId: get("parent"),
    labelIds: get("label")?.split(",").filter(Boolean),
    priorities: get("priorities")?.split(",").filter(Boolean),
    blockedOnly: get("blocked") === "1",
    dueFrom: get("dueFrom"),
    dueTo: get("dueTo"),
    dueBefore: get("dueBefore"),
    noDueDate: get("due") === "none",
    limit: get("limit") ? Number(get("limit")) : undefined,
    before: get("before"),
    beforeId: get("beforeId"),
  };
}
