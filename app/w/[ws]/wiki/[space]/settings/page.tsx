import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import type { AccessRole, SpaceMember } from "@/components/wiki/space-access-table";
import { getCtx } from "@/lib/permissions/ctx";
import * as wikiService from "@/lib/wiki/service";
import * as workspaceService from "@/lib/workspaces/service";
import { SpaceSettingsClient } from "./space-settings-client";

function memberRole(access: AccessRole | "none" | null): AccessRole {
  return access === "admin" || access === "edit" || access === "view" ? access : "view";
}

export const instant = false;

export default async function SpaceSettingsPage({ params }: { params: Promise<{ ws: string; space: string }> }) {
  const { ws, space: spaceParam } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const space = await wikiService.getSpace(ctx, workspace.id, spaceParam).catch(() => notFound());

  const canManage = workspace.role === "owner" || space.access === "admin";
  const defaultAccess: "none" | "view" | "edit" =
    space.defaultAccess === "none" || space.defaultAccess === "edit" ? space.defaultAccess : "view";
  const members: SpaceMember[] = space.members.map((member) => ({
    id: member.userId,
    name: member.name,
    email: member.email,
    role: memberRole(member.access),
  }));

  return (
    <AppFrame
      workspace={{
        slug: workspace.slug,
        name: workspace.name,
        initials: workspace.name.slice(0, 2).toUpperCase(),
        role: workspace.role,
      }}
      section="wiki-space"
      spaceKey={space.key}
      breadcrumb={[workspace.name, "Wiki", space.name, "Settings"]}
    >
      <SpaceSettingsClient
        workspaceSlug={ws}
        workspaceId={workspace.id}
        spaceKey={space.key}
        spaceName={space.name}
        description={space.description ?? ""}
        icon={space.icon ?? "📄"}
        defaultAccess={defaultAccess}
        members={members}
        archivedPages={space.archivedPages}
        canManage={canManage}
      />
    </AppFrame>
  );
}
