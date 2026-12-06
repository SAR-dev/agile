import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { formatDate, mockApi } from "@/lib/mock/api";
import type { PageItem, SpaceItem } from "./wiki-home-actions";
import { WikiHomeClient } from "./wiki-home-client";

export const instant = false;

export default async function WikiHomePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const [spaces, pages, currentUser] = await Promise.all([
    mockApi.spaces(workspace.id),
    mockApi.pages(workspace.id),
    mockApi.currentUser(),
  ]);
  const members = new Map((await mockApi.people()).map((person) => [person.id, person]));

  const spaceItems: SpaceItem[] = spaces.map((space) => ({
    id: space.id,
    key: space.key,
    name: space.name,
    description: space.description,
    pageCount: space.pageCount,
    updated: formatDate(space.lastUpdated),
    starred: space.starred,
  }));

  const pageItems: PageItem[] = pages.map((page) => ({
    id: page.id,
    spaceKey: page.spaceKey,
    title: page.title,
    excerpt: page.snippet,
    author: members.get(page.lastEditor.id)?.name ?? page.lastEditor.name,
    authorId: page.lastEditor.id,
    updated: formatDate(page.updatedAt),
  }));

  return (
    <AppFrame workspace={workspace} section="wiki" breadcrumb={[workspace.name, "Wiki"]}>
      <WikiHomeClient
        workspaceSlug={ws}
        spaces={spaceItems}
        pages={pageItems}
        currentUser={currentUser.name}
        currentUserId={currentUser.id}
        isOwner={workspace.role === "owner"}
      />
    </AppFrame>
  );
}
