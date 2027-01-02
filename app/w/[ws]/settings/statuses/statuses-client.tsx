"use client";

import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  archiveStatusAction,
  createStatusAction,
  reorderStatusesAction,
  restoreStatusAction,
  updateStatusAction,
} from "@/app/actions/workspaces";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STATUS_FILL } from "@/components/ui/status-colors";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ActionResult } from "@/lib/action-result";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import { cn } from "@/lib/utils";
import { STATUS_COLORS } from "@/lib/workspaces/status-colors";
import type { StatusCategory, StatusColor, StatusView } from "@/lib/workspaces/statuses";

const CATEGORIES: StatusCategory[] = ["todo", "doing", "done"];
const CATEGORY_LABELS: Record<StatusCategory, "ticketStatus.todo" | "ticketStatus.in_progress" | "ticketStatus.done"> = {
  todo: "ticketStatus.todo",
  doing: "ticketStatus.in_progress",
  done: "ticketStatus.done",
};
const COLOR_LABELS = {
  todo: "statusColorTodo",
  progress: "statusColorProgress",
  done: "statusColorDone",
  amber: "statusColorAmber",
  red: "statusColorRed",
  purple: "statusColorPurple",
  pink: "statusColorPink",
} as const satisfies Record<StatusColor, string>;

/** Owner-managed workspace statuses: rename, recolor, recategorize, reorder, archive. */
export function StatusesClient({ slug, initial, canManage }: { slug: string; initial: StatusView[]; canManage: boolean }) {
  const t = useTranslations("workspace");
  const te = useTranslations("enums");
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [category, setCategory] = React.useState<StatusCategory>("todo");
  const [color, setColor] = React.useState<StatusColor>("todo");
  const { pending: busy, run: runAction } = useActionFeedback();

  React.useEffect(() => setRows(initial), [initial]);

  const categoryLabel = (value: StatusCategory) => te(CATEGORY_LABELS[value]);
  const colorLabel = (value: StatusColor) => (
    <span className="flex items-center gap-2">
      <span className={cn("size-2.5 shrink-0 rounded-full", STATUS_FILL[value])} aria-hidden="true" />
      {t(COLOR_LABELS[value])}
    </span>
  );

  const replace = (updated: StatusView) => setRows((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));

  // Boolean adapter over the shared feedback runner: `pending` drives
  // `busy`, returned and thrown failures toast, success toasts `message`.
  const run = async <T,>(work: () => Promise<ActionResult<T>>, message: string): Promise<boolean> =>
    (await runAction(work, { success: message })).ok;

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    const result = await runAction(() => createStatusAction({ slug, name: trimmed, category, color }), { success: t("statusCreated") });
    if (!result.ok) return;
    setRows((prev) => [...prev.filter((row) => !row.archived), result.data, ...prev.filter((row) => row.archived)]);
    setName("");
    setCreateOpen(false);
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
    <TableRow key={row.id} className={cn("h-11", row.archived && "opacity-60")}>
      <TableCell>
        <StatusLozenge category={row.category} label={row.name} color={row.color} />
      </TableCell>
      <TableCell>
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
      </TableCell>
      <TableCell>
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
      </TableCell>
      <TableCell>
        <Select
          value={row.color}
          disabled={!canManage || busy || row.archived}
          onValueChange={(value) => saveField(row, { color: value as StatusColor })}
        >
          <SelectTrigger aria-label={t("statusColor")} className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_COLORS.map((value) => (
              <SelectItem key={value} value={value}>
                {colorLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell>
        {activeIndex !== null ? (
          <div className="flex items-center gap-0.5">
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
          </div>
        ) : null}
      </TableCell>
      <TableCell>
        {canManage ? (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => toggleArchive(row)}>
            {row.archived ? t("restoreStatus") : t("archiveStatus")}
          </Button>
        ) : null}
      </TableCell>
    </TableRow>
  );

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 text-base font-semibold">{t("statusesTitle")}</h2>
        <Table containerClassName="rounded-lg border border-border">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{t("status")}</TableHead>
              <TableHead>{t("statusName")}</TableHead>
              <TableHead>{t("statusCategory")}</TableHead>
              <TableHead>{t("statusColor")}</TableHead>
              <TableHead>{t("statusOrder")}</TableHead>
              <TableHead>{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {activeRows.map((row, index) => rowLine(row, index))}
            {archivedRows.map((row) => rowLine(row, null))}
          </TableBody>
        </Table>
        {canManage ? (
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> {t("addStatus")}
            </Button>
            <DialogContent className="sm:max-w-md">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void create();
                }}
                className="contents"
              >
                <DialogHeader>
                  <DialogTitle>{t("addStatus")}</DialogTitle>
                </DialogHeader>
                <fieldset disabled={busy} className="m-0 grid min-w-0 gap-3 border-0 p-0">
                  <div className="grid gap-1.5">
                    <Label htmlFor="new-status-name">{t("statusName")}</Label>
                    <Input id="new-status-name" value={name} onChange={(event) => setName(event.target.value)} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="new-status-category">{t("statusCategory")}</Label>
                    <Select value={category} onValueChange={(value) => setCategory(value as StatusCategory)}>
                      <SelectTrigger id="new-status-category">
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
                      <SelectTrigger id="new-status-color">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_COLORS.map((value) => (
                          <SelectItem key={value} value={value}>
                            {colorLabel(value)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <DialogFooter>
                    <Button type="submit" disabled={busy || !name.trim()}>
                      {t("addStatus")}
                    </Button>
                  </DialogFooter>
                </fieldset>
              </form>
            </DialogContent>
          </Dialog>
        ) : null}
      </section>
    </div>
  );
}
