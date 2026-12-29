import { z } from "zod";
import { slugSchema } from "@/lib/api/schemas";
import { projectKeySchema } from "@/lib/projects/schemas";

export const ruleInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  trigger: z.string().min(1).max(80),
  conditions: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
  actions: z.array(z.record(z.string(), z.unknown())).min(1).max(20),
  enabled: z.boolean().optional(),
  projectId: z.uuid().nullable().optional(),
  actorId: z.uuid().nullable().optional(),
});

export const scheduleSchema = z.object({
  cadence: z.enum(["daily", "weekly", "monthly"]),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  monthDay: z.number().int().min(1).max(31).default(1),
  startDate: z.iso.date(),
});

export const createRecurringRuleSchema = z.object({
  workspaceId: z.uuid(),
  projectKey: projectKeySchema,
  templateId: z.uuid(),
  schedule: scheduleSchema,
});

export const recurringRuleTargetSchema = z.object({
  workspaceId: z.uuid(),
  ruleId: z.uuid(),
  enabled: z.boolean().optional(),
});

export const runCustomActionSchema = z.object({
  workspaceId: z.uuid(),
  key: z.string().regex(/^[A-Z][A-Z0-9]*-\d+$/),
  ruleId: z.uuid(),
});

export const dryRunSchema = z.object({
  slug: slugSchema,
  conditions: z.array(z.record(z.string(), z.unknown())).max(20),
  projectId: z.uuid().nullable().optional(),
});

export const createRuleSchema = ruleInputSchema.extend({ slug: slugSchema });
export const updateRuleSchema = ruleInputSchema.partial().extend({ slug: slugSchema, id: z.uuid() });
export const ruleTargetSchema = z.object({ slug: slugSchema, id: z.uuid() });
