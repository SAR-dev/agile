"use client";

import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveFieldAction, createFieldAction, reorderFieldsAction, restoreFieldAction, updateFieldAction } from "@/app/actions/projects";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FieldKind, ProjectFieldView } from "@/lib/projects/fields";
import { cn } from "@/lib/utils";

const KINDS: FieldKind[] = ["text", "number", "select", "user", "date", "checkbox"];
const KIND_LABELS: Record<FieldKind, string> = {
  text: "fieldKindText",
  number: "fieldKindNumber",
  select: "fieldKindSelect",
  user: "fieldKindUser",
  date: "fieldKindDate",
  checkbox: "fieldKindCheckbox",
};

function parseOptions(raw: string): string[] {
  return raw
    .split(",")
    .map((option) => option.trim())
    .filter(Boolean);
}

/** Owner-managed custom fields for one project: label, required, select options, order, archive. Kind is fixed at creation. */
export function ProjectFieldsClient({
  workspaceId,
  projectKey,
  initial,
  canManage,
}: {
  workspaceId: string;
  projectKey: string;
  initial: ProjectFieldView[];
  canManage: boolean;
}) {
  const t = useTranslations("projectSettings");
  const [rows, setRows] = React.useState(initial);
  const [label, setLabel] = React.useState("");
  const [kind, setKind] = React.useState<FieldKind>("text");
  const [required, setRequired] = React.useState(false);
  const [options, setOptions] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRows(initial), [initial]);

  const kindLabel = (value: FieldKind) => t(KIND_LABELS[value] as "fieldKindText");

  const replace = (updated: ProjectFieldView) => setRows((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));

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

  const [optionsError, setOptionsError] = React.useState<string | null>(null);

  const create = async () => {
    const trimmed = label.trim();
    if (!trimmed || busy) return;
    if (kind === "select" && parseOptions(options).length === 0) {
      setOptionsError(t("fieldOptionsRequired"));
      setTimeout(() => document.getElementById("new-field-options")?.focus(), 0);
      return;
    }
    setBusy(true);
    try {
      const result = await createFieldAction({
        workspaceId,
        projectKey,
        label: trimmed,
        kind,
        required,
        ...(kind === "select" ? { options: parseOptions(options) } : {}),
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => [...prev.filter((row) => !row.archived), result.data, ...prev.filter((row) => row.archived)]);
      setLabel("");
      setOptions("");
      setOptionsError(null);
      setRequired(false);
      toast.success(t("fieldCreated"));
    } finally {
      setBusy(false);
    }
  };

  const saveField = async (row: ProjectFieldView, patch: { label?: string; required?: boolean; options?: string[] }): Promise<boolean> => {
    const ok = await run(() => updateFieldAction({ workspaceId, projectKey, fieldId: row.id, ...patch }), t("fieldSaved"));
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
    void run(() => reorderFieldsAction({ workspaceId, projectKey, orderedIds: next.map((row) => row.id) }), t("fieldSaved")).then((ok) => {
      if (ok) setRows((prev) => [...next, ...prev.filter((row) => row.archived)]);
    });
  };

  const toggleArchive = (row: ProjectFieldView) => {
    void run(
      () =>
        row.archived
          ? restoreFieldAction({ workspaceId, projectKey, fieldId: row.id })
          : archiveFieldAction({ workspaceId, projectKey, fieldId: row.id }),
      row.archived ? t("fieldRestored") : t("fieldArchivedToast"),
    ).then((ok) => {
      if (ok) replace({ ...row, archived: !row.archived });
    });
  };

  const activeRows = rows.filter((row) => !row.archived);
  const archivedRows = rows.filter((row) => row.archived);

  const rowLine = (row: ProjectFieldView, activeIndex: number | null) => (
    <div key={row.id} className={cn("flex flex-wrap items-center gap-2 px-3 py-2", row.archived && "opacity-60")}>
      <Input
        aria-label={t("fieldLabel")}
        defaultValue={row.label}
        disabled={!canManage || busy || row.archived}
        className="h-8 w-44"
        onBlur={async (event) => {
          const input = event.currentTarget;
          const value = input.value.trim();
          if (value && value !== row.label) {
            const saved = await saveField(row, { label: value });
            if (!saved) input.value = row.label;
          }
        }}
      />
      <span className="w-24 text-xs text-muted-foreground">{kindLabel(row.kind)}</span>
      <Label htmlFor={`field-required-${row.id}`} className="flex items-center gap-1.5 text-xs font-normal">
        <Checkbox
          id={`field-required-${row.id}`}
          checked={row.required}
          disabled={!canManage || busy || row.archived}
          onCheckedChange={(checked) => saveField(row, { required: checked === true })}
        />
        {t("fieldRequired")}
      </Label>
      {row.kind === "select" ? (
        <Input
          aria-label={t("fieldOptions")}
          defaultValue={(row.options ?? []).join(", ")}
          disabled={!canManage || busy || row.archived}
          className="h-8 w-56"
          placeholder={t("fieldOptionsPlaceholder")}
          onBlur={async (event) => {
            const input = event.currentTarget;
            const next = parseOptions(input.value);
            if (JSON.stringify(next) !== JSON.stringify(row.options ?? [])) {
              const saved = await saveField(row, { options: next });
              if (!saved) input.value = (row.options ?? []).join(", ");
            }
          }}
        />
      ) : null}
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
          {row.archived ? t("restoreField") : t("archiveField")}
        </Button>
      ) : null}
    </div>
  );

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("fieldsTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("fieldsHint")}</p>
      <div className="mt-3 divide-y divide-border rounded-lg border border-border">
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
              <Label htmlFor="new-field-label">{t("fieldLabel")}</Label>
              <Input id="new-field-label" value={label} onChange={(event) => setLabel(event.target.value)} className="w-44" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-field-kind">{t("fieldKind")}</Label>
              <Select value={kind} onValueChange={(value) => setKind(value as FieldKind)}>
                <SelectTrigger id="new-field-kind" className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KINDS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {kindLabel(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {kind === "select" ? (
              <div className="grid gap-1.5">
                <Label htmlFor="new-field-options">{t("fieldOptions")}</Label>
                <Input
                  id="new-field-options"
                  value={options}
                  aria-invalid={optionsError ? true : undefined}
                  aria-describedby={optionsError ? "new-field-options-error" : undefined}
                  onChange={(event) => {
                    setOptions(event.target.value);
                    setOptionsError(null);
                  }}
                  className="w-56"
                  placeholder={t("fieldOptionsPlaceholder")}
                />
                <p id="new-field-options-error" role={optionsError ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                  {optionsError ?? ""}
                </p>
              </div>
            ) : null}
            <Label htmlFor="new-field-required" className="flex h-8 items-center gap-1.5 text-xs font-normal">
              <Checkbox id="new-field-required" checked={required} onCheckedChange={(checked) => setRequired(checked === true)} />
              {t("fieldRequired")}
            </Label>
            <Button type="submit" size="sm" disabled={busy || !label.trim()}>
              <Plus className="size-4" /> {t("addField")}
            </Button>
          </fieldset>
        </form>
      ) : null}
    </section>
  );
}
