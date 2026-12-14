"use client";

import { ExternalLink, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deleteAttachmentAction } from "@/app/actions/attachments";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Pagination, usePagination } from "@/components/ui/pagination";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type ManageFile = {
  id: string;
  name: string;
  attachedTo: string;
  uploader: string;
  size: string;
  href: string;
};

const PAGE_SIZE = 25;

/** Attachment actions for the storage page: open the parent, or delete with confirmation. */
export function StorageFilesTable({ files }: { files: readonly ManageFile[] }) {
  const t = useTranslations("workspace");
  const [rows, setRows] = React.useState<readonly ManageFile[]>(files);
  const [confirmId, setConfirmId] = React.useState<string | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");

  const visible = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => `${row.name} ${row.attachedTo} ${row.uploader}`.toLowerCase().includes(needle));
  }, [rows, query]);
  const paging = usePagination(visible, PAGE_SIZE);

  const remove = async (id: string) => {
    if (deletingId) return;
    const file = rows.find((row) => row.id === id);
    setDeletingId(id);
    try {
      const result = await deleteAttachmentAction({ attachmentId: id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setConfirmId(null);
      setRows((current) => current.filter((row) => row.id !== id));
      toast.success(t("fileDeleted", { name: file?.name ?? t("file") }));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-baseline justify-between gap-2 p-3">
        <h2 className="text-base font-semibold">{t("manageAttachments")}</h2>
        <span className="text-xs tabular-nums text-muted-foreground">{t("fileCount", { count: rows.length })}</span>
      </div>
      {rows.length > PAGE_SIZE ? (
        <div className="px-3 pb-3">
          <Input
            className="max-w-64"
            placeholder={t("searchFiles")}
            aria-label={t("searchAttachments")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              paging.setPage(0);
            }}
          />
        </div>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState className="border-0" title={t("noAttachmentsWorkspace")} />
      ) : visible.length === 0 ? (
        <EmptyState className="border-0" title={t("noAttachmentsMatch")} />
      ) : (
        <Table containerClassName="max-h-[640px] overflow-y-auto">
          <TableHeader sticky>
            <TableRow className="hover:bg-transparent">
              <TableHead>{t("columnFile")}</TableHead>
              <TableHead>{t("columnAttachedTo")}</TableHead>
              <TableHead>{t("columnUploadedBy")}</TableHead>
              <TableHead className="text-right">{t("columnSize")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paging.pageItems.map((file) => (
              <TableRow key={file.id}>
                <TableCell className="font-medium">{file.name}</TableCell>
                <TableCell className="text-muted-foreground">{file.attachedTo}</TableCell>
                <TableCell className="text-muted-foreground">{file.uploader}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{file.size}</TableCell>
                <TableCell>
                  <span className="flex items-center justify-end gap-1">
                    <Button asChild variant="link" size="sm">
                      <Link href={file.href}>
                        {t("openParent")}
                        <ExternalLink className="size-4" />
                      </Link>
                    </Button>
                    <AlertDialog
                      open={confirmId === file.id}
                      onOpenChange={(open) => {
                        if (!open && deletingId === file.id) return;
                        setConfirmId(open ? file.id : null);
                      }}
                    >
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={deletingId === file.id}
                          aria-label={t("deleteFile", { name: file.name })}
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t("deleteFileTitle", { name: file.name })}</AlertDialogTitle>
                          <AlertDialogDescription>{t("deleteFileDescription", { parent: file.attachedTo })}</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel disabled={deletingId === file.id}>{t("cancel")}</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            disabled={deletingId === file.id}
                            aria-busy={deletingId === file.id || undefined}
                            onClick={(event) => {
                              event.preventDefault();
                              void remove(file.id);
                            }}
                          >
                            {t("delete")}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Pagination {...paging} label={t("filesLabel")} onPageChange={paging.setPage} />
    </div>
  );
}
