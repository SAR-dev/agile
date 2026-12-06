import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { formatDateTime, mockApi } from "@/lib/mock/api";
import { HistoryClient, type HistoryVersion } from "./history-client";

export const instant = false;

export default async function WikiPageHistory({ params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  const { ws, space: spaceParam, pageId } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const space = await mockApi.space(workspace.id, spaceParam);
  if (!space) notFound();
  const page = await mockApi.page(workspace.id, space.key, pageId);
  if (!page) notFound();

  const [versions, people] = await Promise.all([mockApi.pageVersions(page.id), mockApi.people()]);
  const names = new Map(people.map((person) => [person.id, person.name]));
  const history: HistoryVersion[] = versions.map((version, index) => ({
    id: version.id,
    label: `Version ${version.number}`,
    savedAt: formatDateTime(version.createdAt),
    author: names.get(version.author.id) ?? version.author.name,
    summary: version.message,
    current: index === 0,
    content: version.content,
  }));

  return (
    <AppFrame
      workspace={workspace}
      section="wiki-space"
      spaceKey={space.key}
      breadcrumb={[workspace.name, "Wiki", space.name, page.title, "History"]}
    >
      <HistoryClient workspaceSlug={ws} spaceKey={space.key} pageId={page.id} pageTitle={page.title} versions={history} />
    </AppFrame>
  );
}
