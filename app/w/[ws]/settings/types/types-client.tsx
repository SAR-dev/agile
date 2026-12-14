"use client";

import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveTypeAction, createTypeAction, reorderTypesAction, restoreTypeAction, updateTypeAction } from "@/app/actions/workspaces";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TypeDot } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { IssueTypeView, ParentRule } from "@/lib/workspaces/issue-types";

const RULES: ParentRule[] = ["none", "epic_child", "subtask", "any"];
const RULE_LABELS: Record<ParentRule, string> = {
  none: "parentRuleNone",
  epic_child: "parentRuleEpicChild",
  subtask: "parentRuleSubtask",
  any: "parentRuleAny",
};
const COLORS = ["story", "bug", "task", "epic"] as const;
type TypeColor = (typeof COLORS)[number];

/** Owner-managed issue types: rename, recolor, change the parent rule, reorder, archive. */
export function TypesClient({ slug, initial, canManage }: { slug: string; initial: IssueTypeView[]; canManage: boolean }) {
  const t = useTranslations("workspace");
  const te = useTranslations("enums");
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [color, setColor] = React.useState<TypeColor>("task");
  const [parentRule, setParentRule] = React.useState<ParentRule>("epic_child");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRows(initial), [initial]);

  const ruleLabel = (value: ParentRule) => t(RULE_LABELS[value] as "parentRuleNone");
  const colorLabel = (value: string) =>
    value === "story" || value === "bug" || value === "task" || value === "epic" ? te(`issueType.${value}`) : value;

  const replace = (updated: IssueTypeView) => setRows((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));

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
      const result = await createTypeAction({ slug, name: trimmed, color, parentRule });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => [...prev.filter((row) => !row.archived), result.data, ...prev.filter((row) => row.archived)]);
      setName("");
      toast.success(t("typeCreated"));
    } finally {
      setBusy(false);
    }
  };

  const saveField = async (row: IssueTypeView, patch: { name?: string; color?: string; parentRule?: ParentRule }): Promise<boolean> => {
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

  const toggleArchive = (row: IssueTypeView) => {
    void run(
      () => (row.archived ? restoreTypeAction({ slug, typeId: row.id }) : archiveTypeAction({ slug, typeId: row.id })),
      row.archived ? t("typeRestored") : t("typeArchivedToast"),
    ).then((ok) => {
      if (ok) replace({ ...row, archived: !row.archived });
    });
  };

  const activeRows = rows.filter((row) => !row.archived);
  const archivedRows = rows.filter((row) => row.archived);

  const rowLine = (row: IssueTypeView, activeIndex: number | null) => (
    <div key={row.id} className={cn("flex flex-wrap items-center gap-2 px-3 py-2", row.archived && "opacity-60")}>
      <TypeDot type={row.key} color={row.color} label={row.name} />
      <span className="w-36 truncate text-sm font-medium">{row.name}</span>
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
        <h2 className="mb-3 text-base font-semibold">{t("typesTitle")}</h2>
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
              <Button type="submit" size="sm" disabled={busy || !name.trim()}>
                <Plus className="size-4" /> {t("addType")}
              </Button>
            </fieldset>
          </form>
        ) : null}
      </section>
    </div>
  );
}
