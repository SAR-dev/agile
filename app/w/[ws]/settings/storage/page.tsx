import { Info } from "lucide-react";
import { notFound } from "next/navigation";
import { type LargestFile, LargestFilesList } from "@/components/settings/largest-files-list";
import { StorageBreakdownBar, type StorageSegment } from "@/components/settings/storage-breakdown-bar";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { mockApi } from "@/lib/mock/api";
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
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const files = await mockApi.storageFiles(workspace.id);
  const used = await mockApi.storageUsed(workspace.id);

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

  const base = `/w/${workspace.slug}`;
  const sidebarItems = [
    { id: "general", label: "General", href: `${base}/settings` },
    { id: "members", label: "Members", href: `${base}/settings/members` },
    { id: "invites", label: "Invites", href: `${base}/settings/invites` },
    { id: "ai", label: "AI settings", href: `${base}/settings/ai` },
    { id: "usage", label: "AI usage", href: `${base}/settings/ai/usage` },
    { id: "storage", label: "Storage", href: `${base}/settings/storage` },
  ].map((item) => ({ ...item, active: item.id === "storage" }));

  return (
    <AppFrame workspace={workspace} section="settings" breadcrumb={["Settings", "Storage"]} sidebarItems={sidebarItems}>
      <div className="mx-auto flex max-w-4xl flex-col gap-5 p-5">
        <PageHeader title="Storage" meta={`${files.length} attachments`} />
        {workspace.role === "member" ? <ReadOnlyBanner /> : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile label="Total storage used" value={formatSize(used)} hint="Across all attachments in this workspace" />
          <StatTile label="Largest file" value={largest[0]?.size ?? "—"} hint={largest[0]?.name ?? "No attachments"} />
        </div>

        <StorageBreakdownBar segments={segments} />
        <LargestFilesList files={largest} />
        {workspace.role === "owner" ? <StorageFilesTable files={manageable} /> : null}
      </div>
    </AppFrame>
  );
}

function ReadOnlyBanner() {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-muted-foreground" role="status">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>Only owners can change workspace settings. You can read everything here, but nothing can be saved.</span>
    </div>
  );
}
