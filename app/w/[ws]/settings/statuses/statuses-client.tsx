"use client";

import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  archiveStatusAction,
  createStatusAction,
  reorderStatusesAction,
  restoreStatusAction,
  updateStatusAction,
} from "@/app/actions/workspaces";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { StatusCategory, StatusColor, StatusView } from "@/lib/workspaces/statuses";

const CATEGORIES: StatusCategory[] = ["todo", "doing", "done"];
const CATEGORY_LABELS: Record<StatusCategory, "issueStatus.todo" | "issueStatus.in_progress" | "issueStatus.done"> = {
  todo: "issueStatus.todo",
  doing: "issueStatus.in_progress",
  done: "issueStatus.done",
};
const COLORS: StatusColor[] = ["todo", "progress", "done"];

/** Owner-managed workspace statuses: rename, recolor, recategorize, reorder, archive. */
export function StatusesClient({ slug, initial, canManage }: { slug: string; initial: StatusView[]; canManage: boolean }) {
  const t = useTranslations("workspace");
  const te = useTranslations("enums");
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState<StatusCategory>("todo");
  const [color, setColor] = React.useState<StatusColor>("todo");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRows(initial), [initial]);

  const categoryLabel = (value: StatusCategory) => te(CATEGORY_LABELS[value]);
  const colorLabel = (value: StatusColor) =>
    t(value === "todo" ? "statusColorTodo" : value === "progress" ? "statusColorProgress" : "statusColorDone");

  const replace = (updated: StatusView) => setRows((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));

  const run = async (work: () => Promise<{ ok: boolean; error?: { message: string } }>, message: string) => {
    setBusy(true);
    const result = await work();
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? "");
      return false;
    }
    toast.success(message);
    return true;
  };

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const result = await createStatusAction({ slug, name: trimmed, category, color });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => [...prev.filter((row) => !row.archived), result.data, ...prev.filter((row) => row.archived)]);
      setName("");
      toast.success(t("statusCreated"));
    } finally {
      setBusy(false);
    }
  };

  const saveField = async (row: StatusView, patch: { name?: string; category?: StatusCategory; color?: StatusColor }): Promise<boolean> => {
    const ok = await run(() => updateStatusAction({ slug, statusId: row.id, ...patch }), t("statusSaved"));
    if (ok) replace({ ...row, ...patch });
    return ok;
  };

  const move = (index: number, direction: -1 | 1) => {
    const active = rows.filter((row) => !row.archived);
    const target = index + direction;
    if (target < 0 || target >= active.length) return;
    const next = [...active];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    void run(() => reorderStatusesAction({ slug, orderedIds: next.map((row) => row.id) }), t("statusSaved")).then((ok) => {
      if (ok) setRows((prev) => [...next, ...prev.filter((row) => row.archived)]);
    });
  };

  const toggleArchive = (row: StatusView) => {
    void run(
      () => (row.archived ? restoreStatusAction({ slug, statusId: row.id }) : archiveStatusAction({ slug, statusId: row.id })),
      row.archived ? t("statusRestored") : t("statusArchivedToast"),
    ).then((ok) => {
      if (ok) replace({ ...row, archived: !row.archived });
    });
  };

  const activeRows = rows.filter((row) => !row.archived);
  const archivedRows = rows.filter((row) => row.archived);

  const rowLine = (row: StatusView, activeIndex: number | null) => (
    <div key={row.id} className={cn("flex flex-wrap items-center gap-2 px-3 py-2", row.archived && "opacity-60")}>
      <StatusLozenge category={row.category} label={row.name} />
      <Input
        aria-label={t("statusName")}
        defaultValue={row.name}
        disabled={!canManage || busy || row.archived}
        className="h-8 w-44"
        onBlur={async (event) => {
          const input = event.currentTarget;
          const value = input.value.trim();
          if (value && value !== row.name) {
            const saved = await saveField(row, { name: value });
            if (!saved) input.value = row.name;
          }
        }}
      />
      <Select
        value={row.category}
        disabled={!canManage || busy || row.archived}
        onValueChange={(value) => saveField(row, { category: value as StatusCategory })}
      >
        <SelectTrigger aria-label={t("statusCategory")} className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {CATEGORIES.map((value) => (
            <SelectItem key={value} value={value}>
              {categoryLabel(value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={row.color}
        disabled={!canManage || busy || row.archived}
        onValueChange={(value) => saveField(row, { color: value as StatusColor })}
      >
        <SelectTrigger aria-label={t("statusColor")} className="w-32">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {COLORS.map((value) => (
            <SelectItem key={value} value={value}>
              {colorLabel(value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {activeIndex !== null ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("moveUp")}
            disabled={!canManage || busy || activeIndex === 0}
            onClick={() => move(activeIndex, -1)}
          >
            <ChevronUp className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("moveDown")}
            disabled={!canManage || busy || activeIndex === activeRows.length - 1}
            onClick={() => move(activeIndex, 1)}
          >
            <ChevronDown className="size-4" />
          </Button>
        </>
      ) : null}
      {canManage ? (
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => toggleArchive(row)} className="ml-auto">
          {row.archived ? t("restoreStatus") : t("archiveStatus")}
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 text-base font-semibold">{t("statusesTitle")}</h2>
        <div className="divide-y divide-border rounded-lg border border-border">
          {activeRows.map((row, index) => rowLine(row, index))}
          {archivedRows.map((row) => rowLine(row, null))}
        </div>
        {canManage ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0 mt-4 flex flex-wrap items-end gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="new-status-name">{t("statusName")}</Label>
                <Input id="new-status-name" value={name} onChange={(event) => setName(event.target.value)} className="w-44" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="new-status-category">{t("statusCategory")}</Label>
                <Select value={category} onValueChange={(value) => setCategory(value as StatusCategory)}>
                  <SelectTrigger id="new-status-category" className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {categoryLabel(value)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="new-status-color">{t("statusColor")}</Label>
                <Select value={color} onValueChange={(value) => setColor(value as StatusColor)}>
                  <SelectTrigger id="new-status-color" className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COLORS.map((value) => (
                      <SelectItem key={value} value={value}>
                        {colorLabel(value)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" size="sm" disabled={busy || !name.trim()}>
                <Plus className="size-4" /> {t("addStatus")}
              </Button>
            </fieldset>
          </form>
        ) : null}
      </section>
    </div>
  );
}
