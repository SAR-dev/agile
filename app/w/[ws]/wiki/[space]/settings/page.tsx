import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import type { AccessRole, SpaceMember } from "@/components/wiki/space-access-table";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { getSpace } from "@/lib/wiki/spaces";
import { listTemplates } from "@/lib/wiki/templates";
import type { TemplateView } from "@/lib/wiki/types";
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
  const space = await getSpace(ctx, workspace.id, spaceParam).catch(() => notFound());
  const templates = await listTemplates(ctx, workspace.id).catch(() => [] as TemplateView[]);
  const nav = await getTranslations("nav");

  const canManage = workspace.role === "owner" || space.access === "admin";
  const defaultAccess: "none" | "view" | "edit" =
    space.defaultAccess === "none" || space.defaultAccess === "edit" ? space.defaultAccess : "view";
  const members: SpaceMember[] = space.members.map((member) => ({
    id: member.userId,
    name: member.name,
    email: member.email,
    avatarUrl: member.avatarUrl ?? null,
    role: memberRole(member.access),
  }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name, nav("settings")]} />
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
        archived={space.archived}
        canManage={canManage}
        canManageTemplates={can(ctx, "workspace:manage", { workspaceId: workspace.id })}
        templates={templates.map((template) => ({
          id: template.id,
          name: template.name,
          description: template.description,
          isBuiltin: template.isBuiltin,
          contentJson: template.contentJson,
        }))}
      />
    </>
  );
}
