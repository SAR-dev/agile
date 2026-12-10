import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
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
  const [t, nav] = await Promise.all([getTranslations("workspace"), getTranslations("nav")]);
  const kindMeta: Record<FileKind, { label: string; key: StorageSegment["key"] }> = {
    image: { label: t("kindImages"), key: "attachments" },
    document: { label: t("kindDocuments"), key: "wiki" },
    archive: { label: t("kindArchives"), key: "other" },
  };

  const { files, totalBytes: used } = await attachmentService.listForWorkspace(ctx, workspace.id);

  const segments: readonly StorageSegment[] = (Object.keys(kindMeta) as FileKind[]).map((kind) => ({
    key: kindMeta[kind].key,
    label: kindMeta[kind].label,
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
      changed: t("uploaded"),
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
      <ShellBreadcrumb items={[nav("settings"), nav("storage")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("storage")} meta={t("attachmentCount", { count: files.length })} />
        {workspace.role === "member" ? <ReadOnlyNotice /> : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile label={t("totalStorageUsed")} value={formatSize(used)} hint={t("acrossAttachments")} />
          <StatTile label={t("largestFile")} value={largest[0]?.size ?? "—"} hint={largest[0]?.name ?? t("noAttachments")} />
        </div>

        <StorageBreakdownBar segments={segments} />
        <LargestFilesList files={largest} />
        {workspace.role === "owner" ? <StorageFilesTable files={manageable} /> : null}
      </div>
    </>
  );
}
