import { z } from "zod";

export const roleSchema = z.enum(["owner", "member"]);

export const workspaceSlugSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const updateWorkspaceSchema = z.object({
  slug: workspaceSlugSchema,
  name: z.string().min(1).max(80),
  iconKey: z.string().max(200).nullable().optional(),
});

export const memberTargetSchema = z.object({
  slug: workspaceSlugSchema,
  userId: z.uuid(),
});

export const changeRoleSchema = memberTargetSchema.extend({ role: roleSchema });

export const leaveWorkspaceSchema = z.object({ slug: workspaceSlugSchema });

export const inviteMembersSchema = z.object({
  slug: workspaceSlugSchema,
  emails: z.array(z.email()).min(1).max(20),
  role: roleSchema,
});

export const inviteIdSchema = z.object({ id: z.uuid() });
