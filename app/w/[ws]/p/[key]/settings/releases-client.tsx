"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createReleaseAction, updateReleaseAction } from "@/app/actions/projects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ReleaseState, ReleaseView } from "@/lib/projects/releases";

const STATES: ReleaseState[] = ["planned", "active", "released", "archived"];

/** Owner-managed releases: rename, move through the lifecycle, set the timeline dates, archive. */
export function ReleasesClient({
  workspaceId,
  projectKey,
  initial,
  canManage,
}: {
  workspaceId: string;
  projectKey: string;
  initial: ReleaseView[];
  canManage: boolean;
}) {
  const t = useTranslations("projectSettings");
  const te = useTranslations("enums");
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [releaseDate, setReleaseDate] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRows(initial), [initial]);

  const replace = (updated: ReleaseView) => setRows((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));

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
      const result = await createReleaseAction({
        workspaceId,
        projectKey,
        name: trimmed,
        ...(startDate ? { startDate } : {}),
        ...(releaseDate ? { releaseDate } : {}),
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => [...prev, result.data]);
      setName("");
      setStartDate("");
      setReleaseDate("");
      toast.success(t("releaseCreated"));
    } finally {
      setBusy(false);
    }
  };

  const saveField = async (
    row: ReleaseView,
    patch: { name?: string; state?: ReleaseState; startDate?: string | null; releaseDate?: string | null },
  ): Promise<boolean> => {
    const ok = await run(() => updateReleaseAction({ workspaceId, projectKey, releaseId: row.id, ...patch }), t("releaseSaved"));
    if (ok) replace({ ...row, ...patch });
    return ok;
  };

  const toggleArchive = (row: ReleaseView) => {
    const next: ReleaseState = row.state === "archived" ? "planned" : "archived";
    void run(
      () => updateReleaseAction({ workspaceId, projectKey, releaseId: row.id, state: next }),
      next === "archived" ? t("releaseArchived") : t("releaseRestored"),
    ).then((ok) => {
      if (ok) replace({ ...row, state: next });
    });
  };

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("releasesTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("releasesHint")}</p>
      <div className="mt-3 divide-y divide-border rounded-lg border border-border">
        {rows.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <Input
              aria-label={t("releaseName")}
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
            <Select
              value={row.state}
              disabled={!canManage || busy}
              onValueChange={(value) => saveField(row, { state: value as ReleaseState })}
            >
              <SelectTrigger aria-label={t("releaseState")} className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {te(`releaseState.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              aria-label={t("releaseStartDate")}
              type="date"
              defaultValue={row.startDate ?? ""}
              disabled={!canManage || busy}
              className="h-8 w-40"
              onBlur={async (event) => {
                const input = event.currentTarget;
                const value = input.value || null;
                if (value !== row.startDate) {
                  const saved = await saveField(row, { startDate: value });
                  if (!saved) input.value = row.startDate ?? "";
                }
              }}
            />
            <Input
              aria-label={t("releaseDate")}
              type="date"
              defaultValue={row.releaseDate ?? ""}
              disabled={!canManage || busy}
              className="h-8 w-40"
              onBlur={async (event) => {
                const input = event.currentTarget;
                const value = input.value || null;
                if (value !== row.releaseDate) {
                  const saved = await saveField(row, { releaseDate: value });
                  if (!saved) input.value = row.releaseDate ?? "";
                }
              }}
            />
            {canManage ? (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => toggleArchive(row)} className="ml-auto">
                {row.state === "archived" ? t("restoreRelease") : t("archiveRelease")}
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
              <Label htmlFor="new-release-name">{t("releaseName")}</Label>
              <Input id="new-release-name" value={name} onChange={(event) => setName(event.target.value)} className="w-44" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-release-start">{t("releaseStartDate")}</Label>
              <Input
                id="new-release-start"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="w-40"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-release-date">{t("releaseDate")}</Label>
              <Input
                id="new-release-date"
                type="date"
                value={releaseDate}
                onChange={(event) => setReleaseDate(event.target.value)}
                className="w-40"
              />
            </div>
            <Button type="submit" size="sm" disabled={busy || !name.trim()}>
              <Plus className="size-4" /> {t("addRelease")}
            </Button>
          </fieldset>
        </form>
      ) : null}
    </section>
  );
}
