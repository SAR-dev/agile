"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createIssueAction } from "@/app/actions/issues";
import { CreateIssueDialog, type NewIssueDraft } from "@/components/issues/create-issue-dialog";
import { Button } from "@/components/ui/button";

/** Create an epic from the epics page; the dialog's draft is forced to type epic. */
export function CreateEpicButton({ workspaceId, projectKey }: { workspaceId: string; projectKey: string }) {
  const router = useRouter();
  const createEpic = (draft: NewIssueDraft) => {
    void createIssueAction({
      workspaceId,
      projectKey: draft.projectKey,
      title: draft.title,
      type: "epic",
      priority: draft.priority,
      description: draft.description,
    }).then((result) => {
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Epic created");
      router.refresh();
    });
  };
  return (
    <CreateIssueDialog
      projectKey={projectKey}
      onCreate={createEpic}
      trigger={
        <Button type="button">
          <Plus className="size-4" /> Create epic
        </Button>
      }
    />
  );
}
