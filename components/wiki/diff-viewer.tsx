"use client";

import { Columns2, Rows3 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type DiffRow = { kind: "same" | "added" | "removed"; left: string; right: string; leftNo?: number; rightNo?: number };

function rowKey(row: DiffRow) {
  return `${row.kind}-${row.leftNo ?? "-"},${row.rightNo ?? "-"}`;
}

function buildDiff(before: string, after: string): DiffRow[] {
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  const lcs: number[][] = Array.from({ length: oldLines.length + 1 }, () => Array<number>(newLines.length + 1).fill(0));
  for (let i = oldLines.length - 1; i >= 0; i--) {
    for (let j = newLines.length - 1; j >= 0; j--) {
      lcs[i][j] = oldLines[i] === newLines[j] ? (lcs[i + 1]?.[j + 1] ?? 0) + 1 : Math.max(lcs[i + 1]?.[j] ?? 0, lcs[i]?.[j + 1] ?? 0);
    }
  }
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      rows.push({ kind: "same", left: oldLines[i] ?? "", right: newLines[j] ?? "", leftNo: i + 1, rightNo: j + 1 });
      i++;
      j++;
    } else if (i === oldLines.length || (j < newLines.length && (lcs[i]?.[j + 1] ?? 0) > (lcs[i + 1]?.[j] ?? 0))) {
      rows.push({ kind: "added", left: "", right: newLines[j] ?? "", rightNo: j + 1 });
      j++;
    } else {
      rows.push({ kind: "removed", left: oldLines[i] ?? "", right: "", leftNo: i + 1 });
      i++;
    }
  }
  return rows;
}

function DiffText({ row, side }: { row: DiffRow; side: "left" | "right" }) {
  const text = side === "left" ? row.left : row.right;
  const number = side === "left" ? row.leftNo : row.rightNo;
  const added = row.kind === "added" && side === "right";
  const removed = row.kind === "removed" && side === "left";
  return (
    <div
      className={cn(
        "grid grid-cols-[2rem_1fr] gap-2 px-2 py-0.5 font-mono text-xs",
        added && "bg-status-done-bg text-status-done-fg",
        removed && "bg-destructive/10 text-danger-strong",
      )}
    >
      <span className="text-right text-muted-foreground" aria-hidden="true">
        {number ?? ""}
      </span>
      <span className="min-w-0 whitespace-pre-wrap break-words">
        {added ? "+ " : removed ? "- " : "  "}
        {text || "\u00a0"}
      </span>
    </div>
  );
}

type DiffViewerProps = {
  before: string;
  after: string;
  title?: string;
  className?: string;
};

export function DiffViewer({ before, after, title, className }: DiffViewerProps) {
  const t = useTranslations("wiki");
  const [mode, setMode] = React.useState<"inline" | "split">("inline");
  const rows = React.useMemo(() => buildDiff(before, after), [before, after]);
  const added = rows.filter((row) => row.kind === "added").length;
  const removed = rows.filter((row) => row.kind === "removed").length;

  return (
    <div data-slot="diff-viewer" className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-2 py-1.5">
        <p className="text-sm font-medium">
          {title ?? t("changes")}{" "}
          <span className="font-mono text-xs text-muted-foreground">
            +{added} −{removed}
          </span>
        </p>
        <fieldset className="flex items-center gap-1 border-0 p-0" aria-label={t("diffLayout")}>
          <Button
            type="button"
            size="sm"
            variant={mode === "inline" ? "subtle" : "ghost"}
            aria-pressed={mode === "inline"}
            onClick={() => setMode("inline")}
          >
            <Rows3 className="size-4" /> {t("inlineView")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "split" ? "subtle" : "ghost"}
            aria-pressed={mode === "split"}
            onClick={() => setMode("split")}
          >
            <Columns2 className="size-4" /> {t("sideBySide")}
          </Button>
        </fieldset>
      </div>
      {mode === "inline" ? (
        <div className="py-1">
          {rows.map((row) => (
            <DiffText key={rowKey(row)} row={row} side={row.kind === "removed" ? "left" : "right"} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 divide-x divide-border py-1">
          <div>
            <p className="border-b border-border px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t("before")}
            </p>
            {rows.map((row) => (
              <DiffText key={`before-${rowKey(row)}`} row={row} side="left" />
            ))}
          </div>
          <div>
            <p className="border-b border-border px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t("after")}
            </p>
            {rows.map((row) => (
              <DiffText key={`after-${rowKey(row)}`} row={row} side="right" />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
