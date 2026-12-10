import { z } from "zod";
import { slugSchema } from "@/lib/api/schemas";

export const ruleInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  trigger: z.string().min(1).max(80),
  conditions: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
  actions: z.array(z.record(z.string(), z.unknown())).min(1).max(20),
  enabled: z.boolean().optional(),
});

export const createRuleSchema = ruleInputSchema.extend({ slug: slugSchema });
export const updateRuleSchema = ruleInputSchema.partial().extend({ slug: slugSchema, id: z.uuid() });
export const ruleTargetSchema = z.object({ slug: slugSchema, id: z.uuid() });
