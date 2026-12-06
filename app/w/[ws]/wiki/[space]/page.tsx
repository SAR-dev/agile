import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { formatDate, mockApi } from "@/lib/mock/api";
import { type OverviewPage, SpaceOverviewClient } from "./space-overview-client";

export const instant = false;

export default async function SpaceOverviewPage({ params }: { params: Promise<{ ws: string; space: string }> }) {
  const { ws, space: spaceParam } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const space = await mockApi.space(workspace.id, spaceParam);
  if (!space) notFound();

  const [pages, currentUser] = await Promise.all([mockApi.pages(workspace.id, space.key), mockApi.currentUser()]);
  const people = new Map((await mockApi.people()).map((person) => [person.id, person]));
  const overviewPages: OverviewPage[] = pages.map((page) => ({
    id: page.id,
    title: page.title,
    parentId: page.parentId,
    archived: page.archived,
    excerpt: page.snippet,
    author: people.get(page.lastEditor.id)?.name ?? page.lastEditor.name,
    authorId: page.lastEditor.id,
    updated: formatDate(page.updatedAt),
  }));
  const canManage = workspace.role === "owner" || space.access[currentUser.id] === "admin";

  return (
    <AppFrame workspace={workspace} section="wiki-space" spaceKey={space.key} breadcrumb={[workspace.name, "Wiki", space.name]}>
      <SpaceOverviewClient
        workspaceSlug={ws}
        spaceKey={space.key}
        spaceName={space.name}
        description={space.description}
        pages={overviewPages}
        canManage={canManage}
      />
    </AppFrame>
  );
}
