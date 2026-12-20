"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { type LinkableIssue, LinkIssueForm } from "./link-issue-form";
import type { IssueRelation } from "./linked-issues";

export type { LinkableIssue } from "./link-issue-form";

type LinkIssueDialogProps = {
  children?: React.ReactNode;
  workspaceId?: string;
  issues?: LinkableIssue[];
  /** When provided, results come from this search (debounced) instead of filtering `issues`. */
  searchIssues?: (query: string) => Promise<LinkableIssue[]>;
  /** Return false to keep the dialog open after a failed link. */
  onLink?: (issue: LinkableIssue, relation: IssueRelation) => boolean | undefined | Promise<boolean | undefined>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

/**
 * The link-issue dialog: a thin shell around `LinkIssueForm`, which the issue
 * page also renders inline.
 */
function LinkIssueDialog({
  children,
  workspaceId,
  issues = [],
  searchIssues,
  onLink,
  open,
  onOpenChange,
  className,
}: LinkIssueDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const t = useTranslations("issues");
  const isOpen = open ?? internalOpen;
  const changeOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent data-slot="link-issue-dialog" className={cn("sm:max-w-lg", className)}>
        <DialogHeader>
          <DialogTitle>{t("linkIssue")}</DialogTitle>
          <DialogDescription>{t("linkIssueDescription")}</DialogDescription>
        </DialogHeader>
        <LinkIssueForm
          workspaceId={workspaceId}
          issues={issues}
          searchIssues={searchIssues}
          onLink={onLink}
          onDone={() => changeOpen(false)}
          onCancel={() => changeOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

export { LinkIssueDialog };
