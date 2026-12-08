"use client";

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

const DESTINATIONS: { value: SprintDestination; label: string }[] = [
  { value: "backlog", label: "Backlog" },
  { value: "next_sprint", label: "Next sprint" },
  { value: "new_sprint", label: "New sprint" },
];

type CompleteSprintDialogProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  sprintName?: string;
  incompleteCount?: number;
  /** Planned sprints the unfinished issues can move to. */
  availableSprints?: { id: string; name: string }[];
  onComplete?: (choice: CompleteSprintChoice) => void;
};

/** Closing a sprint: unfinished issues are moved to the chosen destination. */
function CompleteSprintDialog({
  open,
  onOpenChange,
  trigger,
  sprintName = "Sprint 14",
  incompleteCount = 0,
  availableSprints = [],
  onComplete,
}: CompleteSprintDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [destination, setDestination] = useState<SprintDestination>("backlog");
  const [nextSprintId, setNextSprintId] = useState("");
  const [newSprintName, setNewSprintName] = useState("");
  const isOpen = open ?? internalOpen;

  const handleOpenChange = (next: boolean) => {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
    if (next) {
      setDestination("backlog");
      setNextSprintId(availableSprints[0]?.id ?? "");
      setNewSprintName(`${sprintName} follow-up`);
    }
  };

  const canComplete =
    destination === "backlog" ||
    (destination === "next_sprint" && Boolean(nextSprintId)) ||
    (destination === "new_sprint" && Boolean(newSprintName.trim()));

  const complete = () => {
    if (!canComplete) return;
    onComplete?.({
      destination,
      ...(destination === "next_sprint" ? { nextSprintId } : {}),
      ...(destination === "new_sprint" ? { newSprintName: newSprintName.trim() } : {}),
    });
    handleOpenChange(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger ?? <Button variant="secondary">Complete sprint</Button>}</DialogTrigger>
      <DialogContent>
        <div data-slot="complete-sprint-dialog" className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Complete {sprintName}?</DialogTitle>
            <DialogDescription>
              {incompleteCount > 0
                ? `${incompleteCount} incomplete ${incompleteCount === 1 ? "issue" : "issues"} will be moved. Completed issues stay here.`
                : "All issues in this sprint are complete."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="incomplete-destination">Move incomplete issues to</Label>
            <Select
              value={destination}
              onValueChange={(value) => {
                const next = DESTINATIONS.find((option) => option.value === value);
                if (next) setDestination(next.value);
              }}
            >
              <SelectTrigger id="incomplete-destination" aria-label="Move incomplete issues to">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DESTINATIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {destination === "next_sprint" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="next-sprint">Move them to</Label>
              {availableSprints.length > 0 ? (
                <Select value={nextSprintId} onValueChange={setNextSprintId}>
                  <SelectTrigger id="next-sprint" aria-label="Move unfinished issues to">
                    <SelectValue placeholder="Choose a sprint" />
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
                <p className="text-xs text-muted-foreground">No other sprint yet — create one first, or send them to the backlog.</p>
              )}
            </div>
          ) : null}
          {destination === "new_sprint" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="new-sprint-name">New sprint name</Label>
              <Input id="new-sprint-name" value={newSprintName} onChange={(event) => setNewSprintName(event.target.value)} />
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={complete} disabled={!canComplete}>
              Complete sprint
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type { CompleteSprintDialogProps };
export { CompleteSprintDialog };
