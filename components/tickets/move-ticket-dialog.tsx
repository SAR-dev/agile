"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createTicketOptionsAction, moveTicketAction } from "@/app/actions/tickets";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatTicketKey } from "@/lib/utils";

const NO_PROJECT = "__none__";

/** Move-to-project picker (A12b): lists the workspace projects except the ticket's current one. */
export function MoveTicketDialog({
  open,
  onOpenChange,
  workspaceId,
  ticketKey,
  currentProjectKey,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  ticketKey: string;
  currentProjectKey: string;
  onMoved: (newKey: string) => void;
}) {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  const terr = useTranslations("errors");
  const [projects, setProjects] = React.useState<{ key: string; name: string }[]>([]);
  const [target, setTarget] = React.useState(NO_PROJECT);
  const [busy, setBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryNonce is an intentional re-run trigger for the Retry button
  React.useEffect(() => {
    if (!open) return;
    setTarget(NO_PROJECT);
    setLoading(true);
    setLoadError(null);
    let cancelled = false;
    void createTicketOptionsAction({ workspaceId, projectKey: currentProjectKey })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setLoadError(result.error.message);
          return;
        }
        setProjects(result.data.projects.filter((project) => project.key !== currentProjectKey));
      })
      .catch(() => {
        if (!cancelled) setLoadError(terr("unexpected"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, workspaceId, currentProjectKey, retryNonce, terr]);

  const submit = async () => {
    if (target === NO_PROJECT) return;
    setBusy(true);
    const result = await moveTicketAction({ workspaceId, key: ticketKey, targetProjectKey: target });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    const newKey = formatTicketKey(result.data.projectKey, result.data.number);
    toast.success(t("movedToProject", { key: newKey }));
    onOpenChange(false);
    onMoved(newKey);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("moveToProject")}</DialogTitle>
          <DialogDescription>{t("moveProjectHint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="move-target-project">{t("moveToProject")}</Label>
          <Select value={target} onValueChange={setTarget} disabled={busy || loading}>
            <SelectTrigger id="move-target-project" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {projects.map((project) => (
                <SelectItem key={project.key} value={project.key}>
                  {project.key}-{project.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {loadError ? (
            <div className="flex items-center justify-between gap-2">
              <span role="alert" className="text-xs text-destructive">
                {loadError}
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setRetryNonce((n) => n + 1)}>
                {tc("retry")}
              </Button>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button
            type="button"
            disabled={busy || loading || loadError !== null || target === NO_PROJECT}
            aria-busy={busy || undefined}
            onClick={() => void submit()}
          >
            {t("moveTicket")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
