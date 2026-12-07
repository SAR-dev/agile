import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppFrame } from "@/components/shell/app-frame";
import { Skeleton } from "@/components/ui/skeleton";
import { mockApi } from "@/lib/mock/api";
import { PageEditorClient } from "./page-editor-client";

export const instant = false;

export default async function WikiPageEditor({ params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  const { ws, space: spaceParam, pageId } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const space = await mockApi.space(workspace.id, spaceParam);
  if (!space) notFound();

  const isNew = pageId === "new";
  const page = isNew ? undefined : await mockApi.page(workspace.id, space.key, pageId);
  if (!isNew && !page) notFound();

  const pages = await mockApi.pages(workspace.id, space.key);
  const title = page?.title ?? "Untitled page";

  return (
    <AppFrame
      workspace={workspace}
      section="wiki-space"
      spaceKey={space.key}
      breadcrumb={[workspace.name, "Wiki", space.name, title, "Edit"]}
    >
      <Suspense
        fallback={
          <div className="p-5">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="mt-4 h-64 w-full" />
          </div>
        }
      >
        <PageEditorClient
          workspaceSlug={ws}
          workspaceId={workspace.id}
          spaceKey={space.key}
          spaceName={space.name}
          pageId={pageId}
          isNew={isNew}
          title={title}
          content={page?.content ?? ""}
          version={page?.version ?? 0}
          pages={pages.map((item) => ({ id: item.id, title: item.title, parentId: item.parentId, archived: item.archived }))}
        />
      </Suspense>
    </AppFrame>
  );
}
