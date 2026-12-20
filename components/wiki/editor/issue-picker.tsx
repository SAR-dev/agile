"use client";

import { useTranslations } from "next-intl";
import { InlineIssueSearch } from "@/components/issues/inline-issue-search";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LinkableIssue } from "@/lib/issues/types";
import type { IssueChipData } from "./issue-node";
import { chipStatusFromCategory } from "./issue-node-base";

/** Search-and-pick dialog for inserting an issue chip into the page. */
export function IssuePicker({
  open,
  onOpenChange,
  workspaceId,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  onPick: (chip: IssueChipData) => void;
}) {
  const te = useTranslations("editor");
  const pick = (issue: LinkableIssue) => {
    onPick({ projectKey: issue.projectKey, number: issue.number, title: issue.title, status: chipStatusFromCategory(issue.category) });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{te("issuePickerTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{te("issuePickerDescription")}</DialogDescription>
        </DialogHeader>
        <InlineIssueSearch workspaceId={workspaceId} autoFocus onPick={pick} />
      </DialogContent>
    </Dialog>
  );
}
