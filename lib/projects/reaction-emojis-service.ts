import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { type Ctx, isSystemAdmin } from "@/lib/permissions/can";
import { MAX_REACTION_EMOJIS, REACTION_EMOJI_PALETTE } from "./reaction-emojis";

/** Validates a candidate set for writing: 1–12 unique palette emojis, order kept. */
export function validateReactionEmojis(value: unknown): string[] {
  const list = Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
  const unique = [...new Set(list)];
  const palette = new Set<string>(REACTION_EMOJI_PALETTE);
  if (unique.length === 0 || unique.length > MAX_REACTION_EMOJIS || unique.some((emoji) => !palette.has(emoji))) {
    throw new ValidationError({ key: "reactionEmojisInvalid" }, { emojis: "invalid" });
  }
  return unique;
}

/**
 * Sets a project's reaction emojis. This is a system-plane action: only
 * instance system admins may change it, regardless of workspace role. A
 * non-admin member gets forbidden; a non-member gets not found so the
 * project's existence is not revealed.
 */
export async function setProjectReactionEmojis(ctx: Ctx, workspaceId: string, key: string, emojis: unknown): Promise<string[]> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, key)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  if (!isSystemAdmin(ctx)) {
    if (!ctx.memberships.has(workspaceId)) throw new NotFoundError("Project not found");
    throw new ForbiddenError("Only system admins can change reaction emojis");
  }
  const validated = validateReactionEmojis(emojis);
  await db.update(projects).set({ reactionEmojis: validated }).where(eq(projects.id, project.id));
  return validated;
}
