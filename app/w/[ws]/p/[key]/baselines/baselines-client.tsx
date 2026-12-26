"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deleteBaselineAction } from "@/app/actions/tickets";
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
import { EmptyState } from "@/components/ui/empty-state";
import { SetDiff, type SetDiffEntry } from "@/components/ui/set-diff";
import { formatDate } from "@/lib/format/date";
import type { BaselineDiff, BaselineView } from "@/lib/tickets/baselines";
import { cn } from "@/lib/utils";

type Row = BaselineView & { canDelete: boolean };

const FIELD_LABELS: Record<string, string> = {
  title: "fieldTitle",
  status: "fieldStatus",
  priority: "fieldPriority",
  assigneeId: "fieldAssignee",
  sprintId: "fieldSprint",
  estimate: "fieldEstimate",
};

/** Baseline list + diff (D4): pick a snapshot to see what changed since it was taken. */
export function BaselinesClient({
  workspaceId,
  projectKey,
  baselines,
  selectedId,
  diff,
}: {
  workspaceId: string;
  projectKey: string;
  baselines: Row[];
  selectedId: string | null;
  diff: BaselineDiff | null;
}) {
  const t = useTranslations("ticketsPage");
  const ti = useTranslations("tickets");
  const terr = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [deletingRow, setDeletingRow] = React.useState<Row | null>(null);

  const remove = async (row: Row) => {
    if (busyId) return;
    setBusyId(row.id);
    try {
      const result = await deleteBaselineAction({ workspaceId, projectKey, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingRow(null);
      toast.success(t("baselineDeleted", { name: row.name }));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusyId(null);
    }
  };

  const toEntry = (entry: BaselineDiff["added"][number]): SetDiffEntry => ({
    id: entry.id,
    projectKey: entry.projectKey,
    number: entry.number,
    title: entry.title,
    note:
      entry.changes.length > 0
        ? entry.changes
            .map((change) => `${ti((FIELD_LABELS[change.field] ?? "fieldTitle") as "fieldTitle")}: ${change.from} → ${change.to}`)
            .join("; ")
        : entry.gone === undefined
          ? undefined
          : entry.gone
            ? t("baselineGone")
            : t("baselineLeftScope"),
  });

  return (
    <div className="flex flex-col gap-4">
      {baselines.length === 0 ? (
        <div className="flex flex-col gap-2 text-center">
          <EmptyState title={t("noBaselines")} className="px-4" />
          <p className="text-sm text-muted-foreground">{t("noBaselinesHint")}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          {baselines.map((row) => (
            <div
              key={row.id}
              className={cn(
                "flex items-center gap-2 border-b border-border px-3 py-2 last:border-b-0",
                row.id === selectedId && "bg-accent/60",
              )}
            >
              <Link href={`${pathname}?baseline=${row.id}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-primary">
                {row.name}
              </Link>
              <span className="shrink-0 text-xs text-muted-foreground">
                {t("baselineCount", { count: row.itemCount })} · {formatDate(row.createdAt, locale)}
              </span>
              {row.canDelete ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="shrink-0 text-destructive"
                  disabled={busyId !== null}
                  aria-busy={busyId === row.id || undefined}
                  onClick={() => setDeletingRow(row)}
                >
                  {t("deleteBaseline")}
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <AlertDialog
        open={deletingRow !== null}
        onOpenChange={(open) => {
          if (!open && busyId) return;
          if (!open) setDeletingRow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteBaselineTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteBaselineBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>{ti("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busyId !== null}
              aria-busy={busyId !== null || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingRow) void remove(deletingRow);
              }}
            >
              {t("deleteBaseline")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {diff ? (
        <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4" aria-label={t("baselineDiffTitle")}>
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-base font-semibold">{t("baselineDiffTitle")}</h2>
            <span className="text-xs text-muted-foreground">
              {t("baselineDiffMeta", { name: diff.baseline.name, beforeCount: diff.baseline.itemCount, now: diff.currentCount })}
            </span>
          </div>
          {diff.truncated ? <p className="text-xs text-destructive">{t("baselineTruncated")}</p> : null}
          <SetDiff added={diff.added.map(toEntry)} removed={diff.removed.map(toEntry)} changed={diff.changed.map(toEntry)} />
        </section>
      ) : baselines.length > 0 ? (
        <p className="text-sm text-muted-foreground">{t("baselinePickOne")}</p>
      ) : null}
    </div>
  );
}
