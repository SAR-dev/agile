"use client";

import { Plus } from "lucide-react";
import { toast } from "sonner";
import { StartSprintDialog } from "@/components/board/start-sprint-dialog";
import { Button } from "@/components/ui/button";

/** Creates a planned sprint in the prototype. */
export function CreateSprintButton() {
  return (
    <StartSprintDialog
      trigger={
        <Button type="button">
          <Plus className="size-4" /> Create sprint
        </Button>
      }
      onStart={({ name }) => toast.success(`${name} created`)}
    />
  );
}
