"use client";

import { ArrowLeft, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { getVersionAction, publishDraftAction, restoreVersionAction } from "@/app/actions/wiki-pages";
import { PageHeader } from "@/components/shell/page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { DiffViewer } from "@/components/wiki/diff-viewer";
import { VersionList } from "@/components/wiki/version-list";
import { jsonToPlainText } from "@/lib/wiki/content-text";

export type HistoryVersion = {
  id: string;
  versionNumber: number;
  label: string;
  savedAt: string;
  author: string;
  authorId: string;
  summary?: string;
  current: boolean;
};

type HistoryClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  pageTitle: string;
  canEdit: boolean;
  initialVersionId?: string;
  currentContentJson: Record<string, unknown> | null;
  versions: HistoryVersion[];
  drafts?: { authorId: string; author: string; authorAvatarUrl?: string | null; title: string | null; updatedAt: string }[];
};

export function HistoryClient({
  workspaceSlug,
  workspaceId,
  spaceKey,
  pageId,
  pageTitle,
  canEdit,
  initialVersionId,
  currentContentJson,
  versions,
  drafts = [],
}: HistoryClientProps) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const terr = useTranslations("errors");
  const tc = useTranslations("common");
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const [selectedId, setSelectedId] = React.useState(() => {
    const linked = initialVersionId ? versions.find((version) => version.id === initialVersionId) : undefined;
    // Default to the latest previous version so the first diff shows the last change.
    return linked?.id ?? versions[1]?.id ?? versions[0]?.id ?? "";
  });
  const [restoreNumber, setRestoreNumber] = React.useState<number | null>(null);
  const [publishDraftTarget, setPublishDraftTarget] = React.useState<{ authorId: string; author: string } | null>(null);
  const [publishingDraft, setPublishingDraft] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const [selectedText, setSelectedText] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const request = React.useRef(0);

  const current = versions.find((version) => version.current) ?? versions[0];
  const selected = versions.find((version) => version.id === selectedId) ?? current;
  const pending = versions.find((version) => version.versionNumber === restoreNumber);
  const currentText = React.useMemo(() => jsonToPlainText(currentContentJson), [currentContentJson]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryNonce is an intentional re-run trigger for the Retry button
  React.useEffect(() => {
    if (!selected) return;
    const token = ++request.current;
    setSelectedText(null);
    setLoadError(null);
    void (async () => {
      const result = await getVersionAction({ workspaceId, spaceKey, pageId, versionNumber: selected.versionNumber });
      if (token !== request.current) return;
      if (!result.ok) {
        setLoadError(result.error?.message ?? t("loadVersionFailed"));
        return;
      }
      setSelectedText(jsonToPlainText(result.data.contentJson));
    })();
  }, [selected, workspaceId, spaceKey, pageId, t, retryNonce]);

  const publishDraft = async () => {
    if (!publishDraftTarget || publishingDraft) return;
    setPublishingDraft(true);
    try {
      const result = await publishDraftAction({ workspaceId, spaceKey, pageId, authorId: publishDraftTarget.authorId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setPublishDraftTarget(null);
      toast.success(result.data.conflict ? t("draftMergedConflict") : t("draftPublished", { version: result.data.versionNumber }));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setPublishingDraft(false);
    }
  };

  const restore = async () => {
    if (restoreNumber === null || restoring) return;
    setRestoring(true);
    const result = await restoreVersionAction({ workspaceId, spaceKey, pageId, versionNumber: restoreNumber });
    setRestoring(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    setRestoreNumber(null);
    toast.success(t("restoredAs", { version: result.data.versionNumber }));
    router.refresh();
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-4 md:p-5">
      <PageHeader
        title={tw("versionHistory")}
        meta={pageTitle}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href={`${base}/${pageId}`}>
                <ArrowLeft className="size-4" /> {t("backToPage")}
              </Link>
            </Button>
            <CopyButton value={`${base}/${pageId}/history${selected ? `?v=${selected.id}` : ""}`} label={t("copyLinkToVersion")} />
            {canEdit && versions[1] ? (
              <Button type="button" variant="secondary" onClick={() => setRestoreNumber(versions[1].versionNumber)}>
                <RotateCcw className="size-4" /> {t("rollback")}
              </Button>
            ) : null}
          </>
        }
      />

      {versions.length && selected ? (
        <>
          <VersionList
            versions={versions}
            showCaption={false}
            selectedId={selected.id}
            onCompare={(id) => setSelectedId(id)}
            onRestore={
              canEdit
                ? (id) => {
                    const version = versions.find((item) => item.id === id);
                    if (version) setRestoreNumber(version.versionNumber);
                  }
                : undefined
            }
          />
          {selectedText !== null ? (
            <DiffViewer
              before={selectedText}
              after={currentText}
              title={t("compareTitle", { before: selected.label, after: current.label })}
            />
          ) : loadError !== null ? (
            <div className="flex items-center gap-3 text-sm">
              <span role="alert" className="text-destructive">
                {loadError}
              </span>
              <Button type="button" variant="secondary" size="sm" onClick={() => setRetryNonce((n) => n + 1)}>
                {tc("retry")}
              </Button>
            </div>
          ) : (
            <span className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
              <Spinner /> {t("loadingVersion")}
            </span>
          )}
        </>
      ) : (
        <EmptyState title={t("noVersions")} />
      )}

      {canEdit && drafts.length > 0 ? (
        <section aria-labelledby="page-drafts-title" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
          <h2 id="page-drafts-title" className="text-base font-semibold">
            {t("drafts")}
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {drafts.map((draft) => (
              <li key={draft.authorId} className="flex items-center gap-3 py-2">
                <UserAvatar id={draft.authorId} name={draft.author} src={draft.authorAvatarUrl} className="size-6 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{draft.title || draft.author}</span>
                  <span className="block text-xs text-muted-foreground">
                    {draft.author} · {draft.updatedAt}
                  </span>
                </span>
                <Button type="button" size="sm" variant="secondary" onClick={() => setPublishDraftTarget(draft)}>
                  {t("publishDraft")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <AlertDialog
        open={publishDraftTarget !== null}
        onOpenChange={(open) => {
          if (!open && publishingDraft) return;
          if (!open) setPublishDraftTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("publishDraftTitle", { author: publishDraftTarget?.author ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("publishDraftBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={publishingDraft}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={publishingDraft}
              aria-busy={publishingDraft || undefined}
              onClick={(event) => {
                event.preventDefault();
                void publishDraft();
              }}
            >
              {t("publishDraft")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={restoreNumber !== null}
        onOpenChange={(open) => {
          if (!open && restoring) return;
          if (!open) setRestoreNumber(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("restoreTitle", { label: pending?.label ?? t("thisVersion") })}</AlertDialogTitle>
            <AlertDialogDescription>{t("restoreDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoring}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={restoring}
              aria-busy={restoring || undefined}
              onClick={(event) => {
                event.preventDefault();
                void restore();
              }}
            >
              {restoring ? t("restoring") : t("restore")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
