"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { getVersionAction, restoreVersionAction } from "@/app/actions/wiki";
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
}: HistoryClientProps) {
  const router = useRouter();
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const [selectedId, setSelectedId] = React.useState(() => {
    const linked = initialVersionId ? versions.find((version) => version.id === initialVersionId) : undefined;
    // Default to the latest previous version so the first diff shows the last change.
    return linked?.id ?? versions[1]?.id ?? versions[0]?.id ?? "";
  });
  const [restoreNumber, setRestoreNumber] = React.useState<number | null>(null);
  const [restoring, setRestoring] = React.useState(false);
  const [selectedText, setSelectedText] = React.useState<string | null>(null);
  const request = React.useRef(0);

  const current = versions.find((version) => version.current) ?? versions[0];
  const selected = versions.find((version) => version.id === selectedId) ?? current;
  const pending = versions.find((version) => version.versionNumber === restoreNumber);
  const currentText = React.useMemo(() => jsonToPlainText(currentContentJson), [currentContentJson]);

  React.useEffect(() => {
    if (!selected) return;
    const token = ++request.current;
    setSelectedText(null);
    void (async () => {
      const result = await getVersionAction({ workspaceId, spaceKey, pageId, versionNumber: selected.versionNumber });
      if (token !== request.current) return;
      if (!result.ok) {
        toast.error(result.error?.message ?? "Could not load this version");
        return;
      }
      setSelectedText(jsonToPlainText(result.data.contentJson));
    })();
  }, [selected, workspaceId, spaceKey, pageId]);

  const restore = async () => {
    if (restoreNumber === null) return;
    setRestoring(true);
    const result = await restoreVersionAction({ workspaceId, spaceKey, pageId, versionNumber: restoreNumber });
    setRestoring(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    setRestoreNumber(null);
    toast.success(`Restored as v${result.data.versionNumber}`);
    router.refresh();
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader
        title="Version history"
        meta={pageTitle}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href={`${base}/${pageId}`}>
                <ArrowLeft className="size-4" /> Back to page
              </Link>
            </Button>
            <CopyButton value={`${base}/${pageId}/history${selected ? `?v=${selected.id}` : ""}`} label="Copy link to version" />
          </>
        }
      />

      {versions.length && selected ? (
        <>
          <VersionList
            versions={versions}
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
            <DiffViewer before={selectedText} after={currentText} title={`${selected.label} → ${current.label}`} />
          ) : (
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Loading version…
            </span>
          )}
        </>
      ) : (
        <EmptyState title="No saved versions for this page yet." />
      )}

      <AlertDialog
        open={restoreNumber !== null}
        onOpenChange={(open) => {
          if (!open) setRestoreNumber(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore {pending?.label ?? "this version"}?</AlertDialogTitle>
            <AlertDialogDescription>
              Restoring publishes it as a new version on top of the current one. The current version stays in the history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={restoring} onClick={() => void restore()}>
              {restoring ? "Restoring…" : "Restore"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
