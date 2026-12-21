import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import type { Ctx } from "@/lib/permissions/can";
import * as workspaceService from "@/lib/workspaces/service";
import { avatarSrc } from "./avatar";

/** A colleague's profile, only when both the viewer and that person belong to the workspace. */
export async function getMemberProfile(ctx: Ctx, slug: string, userId: string) {
  const workspace = await workspaceService.getBySlugScoped(ctx, slug);
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(userId)) return null;
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      avatarKey: users.avatarKey,
      jobTitle: users.jobTitle,
      bio: users.bio,
      team: users.team,
      location: users.location,
      skills: users.skills,
      links: users.links,
      deactivatedAt: users.deactivatedAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, userId)))
    .limit(1);
  if (!row) return null;
  const { avatarKey, ...profile } = row;
  return { ...profile, avatarUrl: avatarSrc(row.id, avatarKey), workspaceName: workspace.name };
}

/** The editable details of one account, for its own settings form. */
export async function getProfileDetails(userId: string) {
  const [row] = await db
    .select({
      jobTitle: users.jobTitle,
      bio: users.bio,
      team: users.team,
      location: users.location,
      skills: users.skills,
      links: users.links,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return {
    jobTitle: row?.jobTitle ?? "",
    bio: row?.bio ?? "",
    team: row?.team ?? "",
    location: row?.location ?? "",
    skills: row?.skills ?? [],
    links: row?.links ?? [],
  };
}
