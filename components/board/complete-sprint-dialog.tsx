"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type SprintDestination = "backlog" | "next_sprint" | "new_sprint";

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
  onComplete?: (destination: SprintDestination) => void;
};

/** Closing a sprint: unfinished issues are moved to the chosen destination. */
function CompleteSprintDialog({
  open,
  onOpenChange,
  trigger,
  sprintName = "Sprint 14",
  incompleteCount = 0,
  onComplete,
}: CompleteSprintDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [destination, setDestination] = useState<SprintDestination>("backlog");
  const isOpen = open ?? internalOpen;

  const handleOpenChange = (next: boolean) => {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
    if (next) setDestination("backlog");
  };

  const complete = () => {
    onComplete?.(destination);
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
          <DialogFooter>
            <Button variant="secondary" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={complete}>Complete sprint</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type { CompleteSprintDialogProps };
export { CompleteSprintDialog };
