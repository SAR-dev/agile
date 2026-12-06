"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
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
import { DiffViewer } from "@/components/wiki/diff-viewer";
import { VersionList } from "@/components/wiki/version-list";

export type HistoryVersion = {
  id: string;
  label: string;
  savedAt: string;
  author: string;
  summary: string;
  current: boolean;
  content: string;
};

type HistoryClientProps = {
  workspaceSlug: string;
  spaceKey: string;
  pageId: string;
  pageTitle: string;
  versions: HistoryVersion[];
};

export function HistoryClient({ workspaceSlug, spaceKey, pageId, pageTitle, versions }: HistoryClientProps) {
  const [selectedId, setSelectedId] = React.useState(versions[1]?.id ?? versions[0]?.id ?? "");
  const [restoreId, setRestoreId] = React.useState<string | null>(null);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const current = versions.find((version) => version.current) ?? versions[0];
  const selected = versions.find((version) => version.id === selectedId) ?? current;
  const pending = versions.find((version) => version.id === restoreId);

  return (
    <div className="flex flex-col gap-5 p-5">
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

      {versions.length && selected && current ? (
        <>
          <VersionList versions={versions} onCompare={setSelectedId} onRestore={(id) => setRestoreId(id)} />
          <DiffViewer before={selected.content} after={current.content} title={`${selected.label} → ${current.label}`} />
        </>
      ) : (
        <EmptyState title="No saved versions for this page yet." />
      )}

      <AlertDialog
        open={restoreId !== null}
        onOpenChange={(open) => {
          if (!open) setRestoreId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore {pending?.label ?? "this version"}?</AlertDialogTitle>
            <AlertDialogDescription>
              Restoring creates a new version with this content. The current version stays in the history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => toast.success(`Restored ${pending?.label ?? "version"} as a new version`)}>
              Restore
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
