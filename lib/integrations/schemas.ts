import { z } from "zod";
import { slugSchema } from "@/lib/api/schemas";

export const createIntegrationEndpointSchema = z.object({
  slug: slugSchema,
  provider: z.enum(["github", "gitlab", "generic"]),
  name: z.string().trim().min(1).max(80),
});

export const integrationEndpointTargetSchema = z.object({ slug: slugSchema, id: z.uuid() });
export const removeDevLinkSchema = z.object({ workspaceId: z.uuid(), key: z.string().min(1).max(32), linkId: z.uuid() });
export const setIntegrationEndpointEnabledSchema = integrationEndpointTargetSchema.extend({ enabled: z.boolean() });

const gitConnectionBaseSchema = z.object({ slug: slugSchema, name: z.string().trim().min(1).max(80) });

export const createGitConnectionSchema = z.discriminatedUnion("provider", [
  gitConnectionBaseSchema.extend({
    provider: z.literal("github"),
    installationId: z
      .string()
      .trim()
      .regex(/^\d{1,20}$/),
  }),
  gitConnectionBaseSchema.extend({
    provider: z.literal("gitlab"),
    baseUrl: z.string().trim().min(8).max(500),
    token: z.string().trim().min(8).max(500),
  }),
]);

export const gitConnectionTargetSchema = z.object({ slug: slugSchema, id: z.uuid() });
export const setGitConnectionEnabledSchema = gitConnectionTargetSchema.extend({ enabled: z.boolean() });

export const createRepositoryMappingSchema = z.object({
  slug: slugSchema,
  projectKey: z.string().trim().min(1).max(16),
  connectionId: z.uuid(),
  repoFullName: z.string().trim().min(3).max(300),
  defaultBranch: z.string().trim().max(255).optional(),
  openedStatus: z.string().trim().min(1).max(80).nullable().optional(),
  mergedStatus: z.string().trim().min(1).max(80).nullable().optional(),
});

export const repositoryMappingTargetSchema = z.object({ slug: slugSchema, id: z.uuid() });
export const backfillGitConnectionSchema = gitConnectionTargetSchema;

export const createTicketBranchSchema = z.object({
  workspaceId: z.uuid(),
  key: z.string().min(1).max(32),
  mappingId: z.uuid().optional(),
});
