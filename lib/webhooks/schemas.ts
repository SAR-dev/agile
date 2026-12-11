import { z } from "zod";
import { slugSchema } from "@/lib/api/schemas";

export const createSubscriptionSchema = z.object({
  slug: slugSchema,
  url: z.string().trim().min(1).max(2000),
  events: z.array(z.string().trim().min(1).max(80)).min(1),
});

export const subscriptionTargetSchema = z.object({ slug: slugSchema, id: z.uuid() });
