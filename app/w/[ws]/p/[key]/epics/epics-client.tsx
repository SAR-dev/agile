"use client";

import { Plus } from "lucide-react";
import { toast } from "sonner";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { Button } from "@/components/ui/button";

/** Create an epic from the epics page; type is set to epic in the dialog. */
export function CreateEpicButton() {
  return (
    <CreateIssueDialog onCreate={(draft) => toast.success(`Epic "${draft.title}" drafted`)}>
      <Button type="button">
        <Plus className="size-4" /> Create epic
      </Button>
    </CreateIssueDialog>
  );
}
