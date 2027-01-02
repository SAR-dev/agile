"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { getVersionAction, publishDraftAction, restoreVersionAction } from "@/app/actions/wiki-pages";
import { PersonLink } from "@/components/people/person-link";
import { PageBody, PageHeader } from "@/components/shell/page-header";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  /** Paging of the version list (50 per page). */
  versionPage?: number;
  versionPageCount?: number;
  versionTotal?: number;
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
  versionPage = 1,
  versionPageCount = 1,
  versionTotal,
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
  // The other side of the diff: "current" (the live page) or any listed version.
  const [compareId, setCompareId] = React.useState("current");
  const [restoreNumber, setRestoreNumber] = React.useState<number | null>(null);
  const [publishDraftTarget, setPublishDraftTarget] = React.useState<{ authorId: string; author: string } | null>(null);
  const [publishingDraft, setPublishingDraft] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const [beforeText, setBeforeText] = React.useState<string | null>(null);
  const [afterText, setAfterText] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const request = React.useRef(0);

  const current = versions.find((version) => version.current) ?? versions[0];
  const selected = versions.find((version) => version.id === selectedId) ?? current;
  const afterVersion = versions.find((version) => version.id === compareId);
  const pending = versions.find((version) => version.versionNumber === restoreNumber);
  const currentText = React.useMemo(() => jsonToPlainText(currentContentJson), [currentContentJson]);
  const afterLabel = afterVersion?.label ?? t("versionLabel", { number: versionTotal ?? current?.versionNumber ?? 0 });

  const textOf = React.useCallback(
    async (version: HistoryVersion): Promise<string> => {
      if (version.current) return currentText;
      const result = await getVersionAction({ workspaceId, spaceKey, pageId, versionNumber: version.versionNumber });
      if (!result.ok) throw new Error(result.error?.message ?? t("loadVersionFailed"));
      return jsonToPlainText(result.data.contentJson);
    },
    [currentText, workspaceId, spaceKey, pageId, t],
  );

  // Both sides of the diff load together, so a slow version never shows stale text next to a fresh one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: retryNonce is an intentional re-run trigger for the Retry button
  React.useEffect(() => {
    if (!selected) return;
    const token = ++request.current;
    setBeforeText(null);
    setAfterText(null);
    setLoadError(null);
    void (async () => {
      try {
        const before = await textOf(selected);
        const after = afterVersion ? await textOf(afterVersion) : currentText;
        if (token !== request.current) return;
        setBeforeText(before);
        setAfterText(after);
      } catch (error) {
        if (token !== request.current) return;
        setLoadError(error instanceof Error ? error.message : t("loadVersionFailed"));
      }
    })();
  }, [selected, afterVersion, textOf, currentText, t, retryNonce]);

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
    <>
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
      <PageBody>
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
            {versionPageCount > 1 ? (
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>{t("pageOf", { page: versionPage, pages: versionPageCount })}</span>
                <div className="flex items-center gap-2">
                  {versionPage > 1 ? (
                    <Button asChild variant="secondary" size="sm">
                      <Link href={`${base}/${pageId}/history?page=${versionPage - 1}`}>
                        <ChevronLeft className="size-4" /> {t("previousPage")}
                      </Link>
                    </Button>
                  ) : null}
                  {versionPage < versionPageCount ? (
                    <Button asChild variant="secondary" size="sm">
                      <Link href={`${base}/${pageId}/history?page=${versionPage + 1}`}>
                        {t("nextPage")} <ChevronRight className="size-4" />
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">{t("compareWith")}</span>
              <Select value={compareId} onValueChange={setCompareId}>
                <SelectTrigger className="h-7 w-56" aria-label={t("compareWith")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="current">
                    {t("versionLabel", { number: versionTotal ?? current?.versionNumber ?? 0 })} · {t("current")}
                  </SelectItem>
                  {versions.map((version) => (
                    <SelectItem key={version.id} value={version.id}>
                      {version.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {beforeText !== null && afterText !== null ? (
              <DiffViewer before={beforeText} after={afterText} title={t("compareTitle", { before: selected.label, after: afterLabel })} />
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
                  <PersonLink id={draft.authorId} className="shrink-0">
                    <UserAvatar id={draft.authorId} name={draft.author} src={draft.authorAvatarUrl} className="size-6 shrink-0" />
                  </PersonLink>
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
      </PageBody>
    </>
  );
}
