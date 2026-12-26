"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type SprintDestination = "backlog" | "next_sprint" | "new_sprint";

export type CompleteSprintChoice = {
  destination: SprintDestination;
  /** For `next_sprint`. */
  nextSprintId?: string;
  /** For `new_sprint`. */
  newSprintName?: string;
};

type CompleteSprintDialogProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  sprintName?: string;
  incompleteCount?: number;
  /** Planned sprints the unfinished tickets can move to. */
  availableSprints?: { id: string; name: string }[];
  /** Return false (or resolve false) to keep the dialog open on failure. */
  onComplete?: (choice: CompleteSprintChoice) => unknown;
};

/** Closing a sprint: unfinished tickets are moved to the chosen destination. */
function CompleteSprintDialog({
  open,
  onOpenChange,
  trigger,
  sprintName = "Sprint 14",
  incompleteCount = 0,
  availableSprints = [],
  onComplete,
}: CompleteSprintDialogProps) {
  const t = useTranslations("board");
  const destinations: { value: SprintDestination; label: string }[] = [
    { value: "backlog", label: t("destinationBacklog") },
    { value: "next_sprint", label: t("destinationNextSprint") },
    { value: "new_sprint", label: t("destinationNewSprint") },
  ];
  const [internalOpen, setInternalOpen] = useState(false);
  const [destination, setDestination] = useState<SprintDestination>("backlog");
  const [nextSprintId, setNextSprintId] = useState("");
  const [newSprintName, setNewSprintName] = useState("");
  const [pending, setPending] = useState(false);
  const isOpen = open ?? internalOpen;

  const handleOpenChange = (next: boolean) => {
    if (!next && pending) return;
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
    if (next) {
      setDestination("backlog");
      setNextSprintId(availableSprints[0]?.id ?? "");
      setNewSprintName(t("followUpName", { name: sprintName }));
    }
  };

  const canComplete =
    destination === "backlog" ||
    (destination === "next_sprint" && Boolean(nextSprintId)) ||
    (destination === "new_sprint" && Boolean(newSprintName.trim()));

  const complete = async () => {
    if (!canComplete || pending) return;
    setPending(true);
    try {
      const result = await onComplete?.({
        destination,
        ...(destination === "next_sprint" ? { nextSprintId } : {}),
        ...(destination === "new_sprint" ? { newSprintName: newSprintName.trim() } : {}),
      });
      if (result === false) return;
      handleOpenChange(false);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger ?? <Button variant="secondary">{t("completeSprint")}</Button>}</DialogTrigger>
      <DialogContent>
        <fieldset disabled={pending} className="m-0 grid min-w-0 gap-4 border-0 p-0" data-slot="complete-sprint-dialog">
          <DialogHeader>
            <DialogTitle>{t("completeSprintTitle", { name: sprintName })}</DialogTitle>
            <DialogDescription>
              {incompleteCount > 0 ? t("incompleteMoved", { count: incompleteCount }) : t("allComplete")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="incomplete-destination">{t("moveIncompleteTo")}</Label>
            <Select
              value={destination}
              onValueChange={(value) => {
                const next = destinations.find((option) => option.value === value);
                if (next) setDestination(next.value);
              }}
            >
              <SelectTrigger id="incomplete-destination" aria-label={t("moveIncompleteTo")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {destinations.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {destination === "next_sprint" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="next-sprint">{t("moveThemTo")}</Label>
              {availableSprints.length > 0 ? (
                <Select value={nextSprintId} onValueChange={setNextSprintId}>
                  <SelectTrigger id="next-sprint" aria-label={t("moveUnfinishedAria")}>
                    <SelectValue placeholder={t("chooseSprint")} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSprints.map((sprint) => (
                      <SelectItem key={sprint.id} value={sprint.id}>
                        {sprint.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-xs text-muted-foreground">{t("noOtherSprint")}</p>
              )}
            </div>
          ) : null}
          {destination === "new_sprint" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="new-sprint-name">{t("newSprintName")}</Label>
              <Input id="new-sprint-name" value={newSprintName} onChange={(event) => setNewSprintName(event.target.value)} />
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onClick={() => handleOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button onClick={() => void complete()} disabled={!canComplete} aria-busy={pending || undefined}>
              {t("completeSprint")}
            </Button>
          </DialogFooter>
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}

export type { CompleteSprintDialogProps };
export { CompleteSprintDialog };
