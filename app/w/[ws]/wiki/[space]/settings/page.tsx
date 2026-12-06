import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import type { AccessRole, SpaceMember } from "@/components/wiki/space-access-table";
import { mockApi } from "@/lib/mock/api";
import type { SpaceAccess } from "@/lib/mock/types";
import { SpaceSettingsClient } from "./space-settings-client";

function memberRole(access: SpaceAccess | undefined): AccessRole {
  return access === "admin" || access === "edit" ? access : "view";
}

const ICONS: Record<string, string> = { AUTH: "🔐", ENG: "⚙️", PROD: "📘" };

export const instant = false;

export default async function SpaceSettingsPage({ params }: { params: Promise<{ ws: string; space: string }> }) {
  const { ws, space: spaceParam } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const space = await mockApi.space(workspace.id, spaceParam);
  if (!space) notFound();

  const [members, pages, currentUser] = await Promise.all([
    mockApi.members(workspace.id),
    mockApi.pages(workspace.id, space.key),
    mockApi.currentUser(),
  ]);
  const spaceMembers: SpaceMember[] = members.map((member) => ({
    id: member.person.id,
    name: member.person.name,
    email: member.person.email,
    role: memberRole(space.access[member.person.id]),
  }));
  const defaultAccess: "none" | "view" | "edit" =
    space.defaultAccess === "none" || space.defaultAccess === "edit" ? space.defaultAccess : "view";
  const archivedPages = pages.filter((page) => page.archived).map((page) => ({ id: page.id, title: page.title }));
  const canManage = workspace.role === "owner" || space.access[currentUser.id] === "admin";

  return (
    <AppFrame workspace={workspace} section="wiki-space" spaceKey={space.key} breadcrumb={[workspace.name, "Wiki", space.name, "Settings"]}>
      <SpaceSettingsClient
        workspaceSlug={ws}
        spaceKey={space.key}
        spaceName={space.name}
        description={space.description}
        icon={ICONS[space.key] ?? "📄"}
        defaultAccess={defaultAccess}
        members={spaceMembers}
        archivedPages={archivedPages}
        canManage={canManage}
      />
    </AppFrame>
  );
}
