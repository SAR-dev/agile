import { z } from "zod";
import { workPlanSource } from "@/db/schema/enums";

/** Input shapes for the My day services. */

export const planSourceTypeSchema = z.enum(workPlanSource.enumValues);
export type PlanSourceTypeInput = z.infer<typeof planSourceTypeSchema>;

/** A local calendar day (the person's timezone decides what it means). */
export const calendarDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

export const timeZoneSchema = z.string().min(1).max(64).optional();

export const addPlanItemSchema = z.object({
  day: calendarDaySchema,
  sourceType: planSourceTypeSchema,
  sourceId: z.string().uuid(),
  note: z.string().max(2000).optional(),
  hidden: z.boolean().optional(),
});
export type AddPlanItemInput = z.infer<typeof addPlanItemSchema>;

export const movePlanItemSchema = z.object({
  /** Place after this item's rank… */
  afterId: z.string().uuid().nullable(),
  /** …and before this one's. Both null appends to the end. */
  beforeId: z.string().uuid().nullable(),
});

export const editSessionSchema = z
  .object({
    startedAt: z.coerce.date().optional(),
    endedAt: z.coerce.date().nullable().optional(),
  })
  .refine((value) => value.startedAt !== undefined || value.endedAt !== undefined, { message: "Nothing to change" });
