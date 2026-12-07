import { notFound, redirect } from "next/navigation";
import { type LargestFile, LargestFilesList } from "@/components/settings/largest-files-list";
import { StorageBreakdownBar, type StorageSegment } from "@/components/settings/storage-breakdown-bar";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { StatTile } from "@/components/ui/stat-tile";
import * as attachmentService from "@/lib/attachments/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { type ManageFile, StorageFilesTable } from "./storage-client";

type FileKind = "image" | "document" | "archive";

const KIND_META: Record<FileKind, { label: string; key: StorageSegment["key"] }> = {
  image: { label: "Images", key: "attachments" },
  document: { label: "Documents", key: "wiki" },
  archive: { label: "Archives", key: "other" },
};

function formatSize(bytes: number) {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.round(bytes / 1_000)} KB`;
}

function parentHref(base: string, attachedTo: string) {
  return /^[A-Z][A-Z0-9]*-\d+$/.test(attachedTo) ? `${base}/issues/${attachedTo}` : `${base}/wiki`;
}

export const instant = false;

export default async function StorageSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const { files, totalBytes: used } = await attachmentService.listForWorkspace(ctx, workspace.id);

  const segments: readonly StorageSegment[] = (Object.keys(KIND_META) as FileKind[]).map((kind) => ({
    key: KIND_META[kind].key,
    label: KIND_META[kind].label,
    bytes: files.filter((file) => file.kind === kind).reduce((sum, file) => sum + file.sizeBytes, 0),
  }));
  const largest: readonly LargestFile[] = [...files]
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 5)
    .map((file) => ({
      id: file.id,
      name: file.name,
      location: file.attachedTo,
      owner: file.uploader.name,
      changed: "uploaded",
      size: formatSize(file.sizeBytes),
      kind: file.kind,
    }));
  const manageable: readonly ManageFile[] = files.map((file) => ({
    id: file.id,
    name: file.name,
    attachedTo: file.attachedTo,
    uploader: file.uploader.name,
    size: formatSize(file.sizeBytes),
    href: parentHref(`/w/${workspace.slug}`, file.attachedTo),
  }));

  return (
    <>
      <ShellBreadcrumb items={["Settings", "Storage"]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="Storage" meta={`${files.length} attachments`} />
        {workspace.role === "member" ? <ReadOnlyNotice /> : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile label="Total storage used" value={formatSize(used)} hint="Across all attachments in this workspace" />
          <StatTile label="Largest file" value={largest[0]?.size ?? "—"} hint={largest[0]?.name ?? "No attachments"} />
        </div>

        <StorageBreakdownBar segments={segments} />
        <LargestFilesList files={largest} />
        {workspace.role === "owner" ? <StorageFilesTable files={manageable} /> : null}
      </div>
    </>
  );
}
