"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createIssueOptionsAction, moveIssueAction } from "@/app/actions/issues";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatIssueKey } from "@/lib/utils";

const NO_PROJECT = "__none__";

/** Move-to-project picker (A12b): lists the workspace projects except the issue's current one. */
export function MoveIssueDialog({
  open,
  onOpenChange,
  workspaceId,
  issueKey,
  currentProjectKey,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  issueKey: string;
  currentProjectKey: string;
  onMoved: (newKey: string) => void;
}) {
  const t = useTranslations("issues");
  const [projects, setProjects] = React.useState<{ key: string; name: string }[]>([]);
  const [target, setTarget] = React.useState(NO_PROJECT);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setTarget(NO_PROJECT);
    let cancelled = false;
    void createIssueOptionsAction({ workspaceId, projectKey: currentProjectKey })
      .then((result) => {
        if (cancelled || !result.ok) return;
        setProjects(result.data.projects.filter((project) => project.key !== currentProjectKey));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, workspaceId, currentProjectKey]);

  const submit = async () => {
    if (target === NO_PROJECT) return;
    setBusy(true);
    const result = await moveIssueAction({ workspaceId, key: issueKey, targetProjectKey: target });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    const newKey = formatIssueKey(result.data.projectKey, result.data.number);
    toast.success(t("movedToProject", { key: newKey }));
    onOpenChange(false);
    onMoved(newKey);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("moveToProject")}</DialogTitle>
          <DialogDescription>{t("moveProjectHint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="move-target-project">{t("moveToProject")}</Label>
          <Select value={target} onValueChange={setTarget} disabled={busy}>
            <SelectTrigger id="move-target-project" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {projects.map((project) => (
                <SelectItem key={project.key} value={project.key}>
                  [{project.key}] {project.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button type="button" disabled={busy || target === NO_PROJECT} onClick={() => void submit()}>
            {t("moveIssue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
