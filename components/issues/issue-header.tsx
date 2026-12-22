"use client";

import { CalendarClock, Copy, Link2, ListTodo, MoreHorizontal, Play, Square, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { archiveIssueAction, cloneIssueAction } from "@/app/actions/issues";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { InlineTitle } from "@/components/issues/inline-title";
import { MoveIssueDialog } from "@/components/issues/move-issue-dialog";
import { WatchButton } from "@/components/issues/watch-button";
import { MyDayMenuItems } from "@/components/my-day/my-day-menu-items";
import { useAddToTodo } from "@/components/todos/use-add-to-todo";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import type { IssueDetail } from "@/lib/issues/types";
import { cn, formatIssueKey } from "@/lib/utils";

export function IssueHeader({
  ws,
  workspaceId,
  issue,
  issueKey,
  watching,
  watchDisabled,
  onToggleWatch,
  customActions = [],
  onRunCustomAction,
  onSaveTitle,
  branchCommand,
  className,
}: {
  ws: string;
  workspaceId: string;
  issue: IssueDetail;
  issueKey: string;
  watching: boolean;
  watchDisabled?: boolean;
  onToggleWatch: () => void;
  /** Manual custom actions matching this issue (D3); the menu hides when empty. */
  customActions?: { id: string; name: string }[];
  onRunCustomAction?: (ruleId: string) => void;
  onSaveTitle: (title: string) => unknown;
  /** G5: full `git checkout -b …` command; the button renders only when supplied. */
  branchCommand?: string;
  className?: string;
}) {
  const t = useTranslations("issues");
  const tc = useTranslations("common");
  const tt = useTranslations("todos");
  const { addToTodo, adding } = useAddToTodo(workspaceId);
  const tm = useTranslations("myDay");
  const router = useRouter();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const copy = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(message);
    } catch {
      toast.error(tc("copyFailed"));
    }
  };

  const cloneIssue = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await cloneIssueAction({ workspaceId, key: issueKey });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("issueCloned"));
      router.push(`/w/${ws}/issues/${formatIssueKey(result.data.projectKey, result.data.number)}`);
    } finally {
      setBusy(false);
    }
  };

  const archiveIssue = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await archiveIssueAction({ workspaceId, key: issueKey });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setArchiveOpen(false);
      toast.success(t("issueArchived"));
      router.push(`/w/${ws}/p/${issue.projectKey}/issues`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className={cn("flex flex-wrap items-center gap-2 border-b border-border pb-3", className)}>
        <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
        <IssueKey projectKey={issue.projectKey} number={issue.number} />
        <BlockedBadge count={issue.blocked ? 1 : 0} />
        <InlineTitle value={issue.title} onSave={onSaveTitle} className="min-w-56 flex-1" heading />
        {branchCommand ? <CopyButton value={branchCommand} label={t("createBranch")} /> : null}
        <WatchButton watching={watching} count={issue.watchers.length} disabled={watchDisabled} onToggle={onToggleWatch} />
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
          onClick={() => void copy(window.location.href, t("linkCopied"))}
        >
          <Link2 className="size-4" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={t("copyIssueKey")}
          onClick={() => void copy(issueKey, t("issueKeyCopied"))}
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
            <DropdownMenuItem disabled={adding} onSelect={() => void addToTodo("issue", issue.id)}>
              <ListTodo className="size-4" /> {tt("addToTodo")}
            </DropdownMenuItem>
            <MyDayMenuItems workspaceId={workspaceId} sourceType="issue" sourceId={issue.id} />
            <DropdownMenuSeparator />
            {/* Type and sprint are edited in the Details column; no duplicate bar here. */}
            <DropdownMenuItem disabled={busy} onSelect={() => void cloneIssue()}>
              {t("cloneIssue")}
            </DropdownMenuItem>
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
      <AlertDialog
        open={archiveOpen}
        onOpenChange={(open) => {
          if (!open && busy) return;
          setArchiveOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("archiveIssueTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("archiveIssueBody", { key: issueKey })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                void archiveIssue();
              }}
            >
              {t("archiveIssue")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
