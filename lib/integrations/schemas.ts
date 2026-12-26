import { z } from "zod";
import { slugSchema } from "@/lib/api/schemas";

export const createIntegrationEndpointSchema = z.object({
  slug: slugSchema,
  provider: z.enum(["github", "gitlab", "gitea", "forgejo", "generic"]),
  name: z.string().trim().min(1).max(80),
});

export const integrationEndpointTargetSchema = z.object({ slug: slugSchema, id: z.uuid() });
export const removeDevLinkSchema = z.object({ workspaceId: z.uuid(), key: z.string().min(1).max(32), linkId: z.uuid() });
export const setIntegrationEndpointEnabledSchema = integrationEndpointTargetSchema.extend({ enabled: z.boolean() });
