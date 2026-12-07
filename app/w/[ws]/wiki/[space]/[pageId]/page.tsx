import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import type { StatusKey } from "@/components/ui/lozenge";
import { formatDate, mockApi } from "@/lib/mock/api";
import type { WikiPage } from "@/lib/mock/types";
import { formatIssueKey } from "@/lib/utils";
import { PageViewClient } from "./page-view-client";

function fileSize(bytes: number): string {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.round(bytes / 1000)} KB`;
}

export const instant = false;

export default async function WikiPageView({ params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  const { ws, space: spaceParam, pageId } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const space = await mockApi.space(workspace.id, spaceParam);
  if (!space) notFound();
  const page = await mockApi.page(workspace.id, space.key, pageId);
  if (!page) notFound();

  const [pages, issues, files, spaces, people, currentUser] = await Promise.all([
    mockApi.pages(workspace.id, space.key),
    mockApi.issues(workspace.id),
    mockApi.storageFiles(workspace.id),
    mockApi.spaces(workspace.id),
    mockApi.people(),
    mockApi.currentUser(),
  ]);

  const base = `/w/${ws}/wiki/${space.key}`;
  const byId = new Map(pages.map((item) => [item.id, item]));
  const ancestors: WikiPage[] = [];
  let cursor = page.parentId ? byId.get(page.parentId) : undefined;
  while (cursor && ancestors.length < 10) {
    ancestors.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }

  const breadcrumb = [
    { label: space.name, href: base },
    ...ancestors.map((ancestor) => ({ label: ancestor.title, href: `${base}/${ancestor.id}` })),
    { label: page.title },
  ];

  const mentioned = issues.filter((issue) => page.content.includes(formatIssueKey(issue.projectKey, issue.number)));
  const references = mentioned.length ? mentioned : issues.slice(0, 1);
  const relatedIssues = references.map((issue) => ({
    key: formatIssueKey(issue.projectKey, issue.number),
    projectKey: issue.projectKey,
    number: issue.number,
    title: issue.title,
    status: issue.status as StatusKey,
  }));

  const attachments = files
    .filter((file) => file.attachedTo === page.title)
    .map((file) => ({
      id: file.id,
      name: file.name,
      size: fileSize(file.sizeBytes),
      kind: file.kind,
      uploader: people.find((person) => person.id === file.uploader.id)?.name ?? file.uploader.name,
      uploaderId: file.uploader.id,
    }));

  const access = space.access[currentUser.id];
  const canEdit = workspace.role === "owner" || access === "admin" || access === "edit";
  const peopleById = new Map(people.map((person) => [person.id, person]));

  return (
    <AppFrame workspace={workspace} section="wiki-space" spaceKey={space.key} breadcrumb={[workspace.name, "Wiki"]}>
      <PageViewClient
        workspaceSlug={ws}
        workspaceId={workspace.id}
        spaceKey={space.key}
        spaceName={space.name}
        pageId={page.id}
        breadcrumb={breadcrumb}
        title={page.title}
        content={page.content}
        version={page.version}
        editor={peopleById.get(page.lastEditor.id)?.name ?? page.lastEditor.name}
        updated={formatDate(page.updatedAt)}
        archived={page.archived}
        canEdit={canEdit}
        pages={pages.map((item) => ({ id: item.id, title: item.title, parentId: item.parentId, archived: item.archived }))}
        relatedIssues={relatedIssues}
        attachments={attachments}
        spaces={spaces.map((item) => ({ key: item.key, name: item.name }))}
        parents={pages.filter((item) => item.id !== page.id && !item.archived).map((item) => ({ id: item.id, title: item.title }))}
      />
    </AppFrame>
  );
}
