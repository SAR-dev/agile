"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createComponentAction, deleteComponentAction, updateComponentAction } from "@/app/actions/projects";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ComponentView } from "@/lib/projects/components";

const NO_LEAD = "__none__";

type Person = { id: string; name: string };

/** Owner-managed components: rename, assign a lead, delete (issues keep working, unassigned). */
export function ComponentsClient({
  workspaceId,
  projectKey,
  initial,
  people,
  canManage,
}: {
  workspaceId: string;
  projectKey: string;
  initial: ComponentView[];
  people: Person[];
  canManage: boolean;
}) {
  const t = useTranslations("projectSettings");
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [leadId, setLeadId] = React.useState(NO_LEAD);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRows(initial), [initial]);

  const replace = (updated: ComponentView) => setRows((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));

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
      const result = await createComponentAction({
        workspaceId,
        projectKey,
        name: trimmed,
        leadId: leadId === NO_LEAD ? null : leadId,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => [...prev, result.data]);
      setName("");
      setLeadId(NO_LEAD);
      toast.success(t("componentCreated"));
    } finally {
      setBusy(false);
    }
  };

  const saveField = async (row: ComponentView, patch: { name?: string; leadId?: string | null }): Promise<boolean> => {
    const ok = await run(() => updateComponentAction({ workspaceId, projectKey, componentId: row.id, ...patch }), t("componentSaved"));
    if (ok) {
      const lead = patch.leadId !== undefined ? (people.find((person) => person.id === patch.leadId)?.name ?? null) : row.leadName;
      replace({ ...row, ...patch, leadName: lead });
    }
    return ok;
  };

  const [deletingRow, setDeletingRow] = React.useState<ComponentView | null>(null);

  const remove = async (row: ComponentView) => {
    const ok = await run(() => deleteComponentAction({ workspaceId, projectKey, componentId: row.id }), t("componentDeleted"));
    if (ok) {
      setDeletingRow(null);
      setRows((prev) => prev.filter((item) => item.id !== row.id));
    }
  };

  const leadSelect = (value: string, onChange: (value: string) => void, disabled: boolean, id?: string) => (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label={t("componentLead")} className="w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_LEAD}>{t("noLead")}</SelectItem>
        {people.map((person) => (
          <SelectItem key={person.id} value={person.id}>
            {person.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("componentsTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("componentsHint")}</p>
      <div className="mt-3 divide-y divide-border rounded-lg border border-border">
        {rows.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <Input
              aria-label={t("componentName")}
              defaultValue={row.name}
              disabled={!canManage || busy}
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
            {leadSelect(row.leadId ?? NO_LEAD, (value) => saveField(row, { leadId: value === NO_LEAD ? null : value }), !canManage || busy)}
            {canManage ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => setDeletingRow(row)}
                className="ml-auto text-destructive"
              >
                {t("deleteComponent")}
              </Button>
            ) : null}
          </div>
        ))}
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
              <Label htmlFor="new-component-name">{t("componentName")}</Label>
              <Input id="new-component-name" value={name} onChange={(event) => setName(event.target.value)} className="w-44" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-component-lead">{t("componentLead")}</Label>
              {leadSelect(leadId, setLeadId, false, "new-component-lead")}
            </div>
            <Button type="submit" size="sm" disabled={busy || !name.trim()}>
              <Plus className="size-4" /> {t("addComponent")}
            </Button>
          </fieldset>
        </form>
      ) : null}

      <AlertDialog
        open={deletingRow !== null}
        onOpenChange={(open) => {
          if (!open && busy) return;
          if (!open) setDeletingRow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteComponentTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteComponentBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingRow) void remove(deletingRow);
              }}
            >
              {t("deleteComponent")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
