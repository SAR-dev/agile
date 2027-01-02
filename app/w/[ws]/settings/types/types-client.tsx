"use client";

import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { archiveTypeAction, createTypeAction, reorderTypesAction, restoreTypeAction, updateTypeAction } from "@/app/actions/workspaces";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TypeDot } from "@/components/ui/ticket-meta";
import type { ActionResult } from "@/lib/action-result";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import { cn } from "@/lib/utils";
import type { ParentRule, TicketTypeView } from "@/lib/workspaces/ticket-types";

const RULES: ParentRule[] = ["none", "epic_child", "subtask", "any"];
const RULE_LABELS: Record<ParentRule, string> = {
  none: "parentRuleNone",
  epic_child: "parentRuleEpicChild",
  subtask: "parentRuleSubtask",
  any: "parentRuleAny",
};
const COLORS = ["story", "bug", "task", "epic"] as const;
type TypeColor = (typeof COLORS)[number];

/** Owner-managed ticket types: rename, recolor, change the parent rule, reorder, archive. */
export function TypesClient({ slug, initial, canManage }: { slug: string; initial: TicketTypeView[]; canManage: boolean }) {
  const t = useTranslations("workspace");
  const te = useTranslations("enums");
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [color, setColor] = React.useState<TypeColor>("task");
  const [parentRule, setParentRule] = React.useState<ParentRule>("epic_child");
  const { pending: busy, run: runAction } = useActionFeedback();

  React.useEffect(() => setRows(initial), [initial]);

  const ruleLabel = (value: ParentRule) => t(RULE_LABELS[value] as "parentRuleNone");
  const colorLabel = (value: string) =>
    value === "story" || value === "bug" || value === "task" || value === "epic" ? te(`ticketType.${value}`) : value;

  const replace = (updated: TicketTypeView) => setRows((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));

  // Boolean adapter over the shared feedback runner: `pending` drives
  // `busy`, returned and thrown failures toast, success toasts `message`.
  const run = async <T,>(work: () => Promise<ActionResult<T>>, message: string): Promise<boolean> =>
    (await runAction(work, { success: message })).ok;

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    const result = await runAction(() => createTypeAction({ slug, name: trimmed, color, parentRule }), { success: t("typeCreated") });
    if (!result.ok) return;
    setRows((prev) => [...prev.filter((row) => !row.archived), result.data, ...prev.filter((row) => row.archived)]);
    setName("");
    setCreateOpen(false);
  };

  const saveField = async (row: TicketTypeView, patch: { name?: string; color?: string; parentRule?: ParentRule }): Promise<boolean> => {
    const ok = await run(() => updateTypeAction({ slug, typeId: row.id, ...patch }), t("typeSaved"));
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
    void run(() => reorderTypesAction({ slug, orderedIds: next.map((row) => row.id) }), t("typeSaved")).then((ok) => {
      if (ok) setRows((prev) => [...next, ...prev.filter((row) => row.archived)]);
    });
  };

  const toggleArchive = (row: TicketTypeView) => {
    void run(
      () => (row.archived ? restoreTypeAction({ slug, typeId: row.id }) : archiveTypeAction({ slug, typeId: row.id })),
      row.archived ? t("typeRestored") : t("typeArchivedToast"),
    ).then((ok) => {
      if (ok) replace({ ...row, archived: !row.archived });
    });
  };

  const activeRows = rows.filter((row) => !row.archived);
  const archivedRows = rows.filter((row) => row.archived);

  const rowLine = (row: TicketTypeView, activeIndex: number | null) => (
    <TableRow key={row.id} className={cn("h-11", row.archived && "opacity-60")}>
      <TableCell>
        <TypeDot type={row.key} color={row.color} label={row.name} />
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
        <Select value={row.color} disabled={!canManage || busy || row.archived} onValueChange={(value) => saveField(row, { color: value })}>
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
      </TableCell>
      <TableCell>
        <Select
          value={row.parentRule}
          disabled={!canManage || busy || row.archived}
          onValueChange={(value) => saveField(row, { parentRule: value as ParentRule })}
        >
          <SelectTrigger aria-label={t("parentRule")} className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RULES.map((value) => (
              <SelectItem key={value} value={value}>
                {ruleLabel(value)}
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
        <h2 className="mb-3 text-base font-semibold">{t("typesTitle")}</h2>
        <Table containerClassName="rounded-lg border border-border">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{t("type")}</TableHead>
              <TableHead>{t("statusName")}</TableHead>
              <TableHead>{t("statusColor")}</TableHead>
              <TableHead>{t("parentRule")}</TableHead>
              <TableHead>{t("order")}</TableHead>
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
              <Plus className="size-4" /> {t("addType")}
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
                  <DialogTitle>{t("addType")}</DialogTitle>
                </DialogHeader>
                <fieldset disabled={busy} className="m-0 grid min-w-0 gap-3 border-0 p-0">
                  <div className="grid gap-1.5">
                    <Label htmlFor="new-type-name">{t("statusName")}</Label>
                    <Input id="new-type-name" value={name} onChange={(event) => setName(event.target.value)} className="w-44" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="new-type-color">{t("statusColor")}</Label>
                    <Select value={color} onValueChange={(value) => setColor(value as TypeColor)}>
                      <SelectTrigger id="new-type-color" className="w-32">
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
                  <div className="grid gap-1.5">
                    <Label htmlFor="new-type-rule">{t("parentRule")}</Label>
                    <Select value={parentRule} onValueChange={(value) => setParentRule(value as ParentRule)}>
                      <SelectTrigger id="new-type-rule" className="w-56">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RULES.map((value) => (
                          <SelectItem key={value} value={value}>
                            {ruleLabel(value)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <DialogFooter>
                    <Button type="submit" disabled={busy || !name.trim()}>
                      {t("addType")}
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
