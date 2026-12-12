"use client";

import { Copy, Link2, MoreHorizontal, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { archiveIssueAction, cloneIssueAction } from "@/app/actions/issues";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { InlineTitle } from "@/components/issues/inline-title";
import { MoveIssueDialog } from "@/components/issues/move-issue-dialog";
import { WatchButton } from "@/components/issues/watch-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import type { IssueDetail } from "@/lib/issues/types";
import { formatIssueKey } from "@/lib/utils";

export function IssueHeader({
  ws,
  workspaceId,
  issue,
  issueKey,
  watching,
  onToggleWatch,
  customActions = [],
  onRunCustomAction,
  onSaveTitle,
  branchCommand,
}: {
  ws: string;
  workspaceId: string;
  issue: IssueDetail;
  issueKey: string;
  watching: boolean;
  onToggleWatch: () => void;
  /** Manual custom actions matching this issue (D3); the menu hides when empty. */
  customActions?: { id: string; name: string }[];
  onRunCustomAction?: (ruleId: string) => void;
  onSaveTitle: (title: string) => void;
  /** G5: full `git checkout -b …` command; the button renders only when supplied. */
  branchCommand?: string;
}) {
  const t = useTranslations("issues");
  const router = useRouter();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  const copy = (value: string, message: string) => {
    void navigator.clipboard?.writeText(value);
    toast.success(message);
  };

  const cloneIssue = async () => {
    const result = await cloneIssueAction({ workspaceId, key: issueKey });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("issueCloned"));
    router.push(`/w/${ws}/issues/${formatIssueKey(result.data.projectKey, result.data.number)}`);
  };

  const archiveIssue = async () => {
    const result = await archiveIssueAction({ workspaceId, key: issueKey });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("issueArchived"));
    router.push(`/w/${ws}/p/${issue.projectKey}/issues`);
  };

  return (
    <>
      <header className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
        <IssueKey projectKey={issue.projectKey} number={issue.number} />
        <BlockedBadge count={issue.blocked ? 1 : 0} />
        <InlineTitle value={issue.title} onSave={onSaveTitle} className="min-w-56 flex-1" heading />
        {branchCommand ? <CopyButton value={branchCommand} label={t("createBranch")} /> : null}
        <WatchButton watching={watching} count={issue.watchers.length} onToggle={onToggleWatch} />
        {customActions.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" size="sm">
                <Zap className="size-4" /> {t("customActions")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {customActions.map((action) => (
                <DropdownMenuItem key={action.id} onSelect={() => onRunCustomAction?.(action.id)}>
                  {action.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={t("copyIssueLink")}
          onClick={() => copy(window.location.href, t("linkCopied"))}
        >
          <Link2 className="size-4" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={t("copyIssueKey")}
          onClick={() => copy(issueKey, t("issueKeyCopied"))}
        >
          <Copy className="size-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moreIssueActions")}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {/* Type and sprint are edited in the Details column; no duplicate bar here. */}
            <DropdownMenuItem onSelect={() => void cloneIssue()}>{t("cloneIssue")}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMoveOpen(true)}>{t("moveToProject")}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setArchiveOpen(true)}>
              {t("archiveIssue")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <MoveIssueDialog
        open={moveOpen}
        onOpenChange={setMoveOpen}
        workspaceId={workspaceId}
        issueKey={issueKey}
        currentProjectKey={issue.projectKey}
        onMoved={(newKey) => router.push(`/w/${ws}/issues/${newKey}`)}
      />
      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("archiveIssueTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("archiveIssueBody", { key: issueKey })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void archiveIssue()}>{t("archiveIssue")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
