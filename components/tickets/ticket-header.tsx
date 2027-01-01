"use client";

import { Copy, GitBranch, Link2, MoreHorizontal, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { createTicketBranchAction } from "@/app/actions/integrations";
import { archiveTicketAction, cloneTicketAction } from "@/app/actions/tickets";
import { DayPlanMenuItems } from "@/components/day-plan/day-plan-menu-items";
import { BlockedBadge } from "@/components/tickets/blocked-badge";
import { InlineTitle } from "@/components/tickets/inline-title";
import { MoveTicketDialog } from "@/components/tickets/move-ticket-dialog";
import { ParentTrail } from "@/components/tickets/parent-trail";
import type { ParentOption } from "@/components/tickets/pickers/types";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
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
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import type { TicketDetail } from "@/lib/tickets/types";
import { cn, formatTicketKey } from "@/lib/utils";

export function TicketHeader({
  ws,
  workspaceId,
  ticket,
  ticketKey,
  watchControl,
  panel = false,
  actionsSlot,
  customActions = [],
  onRunCustomAction,
  onSaveTitle,
  branchCommand,
  gitBranchTargets = [],
  parents = [],
  canEdit = false,
  className,
}: {
  ws: string;
  workspaceId: string;
  ticket: TicketDetail;
  ticketKey: string;
  watchControl: React.ReactNode;
  /** Side panel: icon-only actions, rendered into the panel's own header row. */
  panel?: boolean;
  actionsSlot?: HTMLElement | null;
  /** Manual custom actions matching this ticket (D3); the menu hides when empty. */
  customActions?: { id: string; name: string }[];
  onRunCustomAction?: (ruleId: string) => void;
  onSaveTitle: (title: string) => unknown;
  /** G5: full `git checkout -b …` command; the button renders only when supplied. */
  branchCommand?: string;
  /** Phase 5: mapped repositories a branch can be created in; the copy command remains the fallback. */
  gitBranchTargets?: { id: string; label: string }[];
  /** Candidates for the parent picker, including the current parent. */
  parents?: ParentOption[];
  canEdit?: boolean;
  className?: string;
}) {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  const terr = useTranslations("errors");
  const _tm = useTranslations("dayPlan");
  const router = useRouter();
  const refreshTicket = useTicketRefresh();
  const [branchBusy, setBranchBusy] = useState(false);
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

  const createBranch = async (mappingId?: string) => {
    if (branchBusy) return;
    setBranchBusy(true);
    try {
      const result = await createTicketBranchAction({ workspaceId, key: ticketKey, mappingId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(
        result.data.existed
          ? t("branchAlreadyExists", { branch: result.data.branch })
          : t("branchCreatedInGit", { branch: result.data.branch }),
      );
      refreshTicket();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBranchBusy(false);
    }
  };

  const cloneTicket = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await cloneTicketAction({ workspaceId, key: ticketKey });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("ticketCloned"));
      router.push(`/w/${ws}/tickets/${formatTicketKey(result.data.projectKey, result.data.number)}`);
    } finally {
      setBusy(false);
    }
  };

  const archiveTicket = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await archiveTicketAction({ workspaceId, key: ticketKey });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setArchiveOpen(false);
      toast.success(t("ticketArchived"));
      router.push(`/w/${ws}/p/${ticket.projectKey}/tickets`);
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <>
      {gitBranchTargets.length === 1 ? (
        <Button
          type="button"
          variant={panel ? "ghost" : "secondary"}
          size={panel ? "icon-sm" : "sm"}
          aria-label={t("createBranchInGit")}
          title={t("createBranchInGit")}
          disabled={branchBusy}
          onClick={() => void createBranch(gitBranchTargets[0]?.id)}
        >
          <GitBranch className="size-4" /> {panel ? null : t("createBranchInGit")}
        </Button>
      ) : gitBranchTargets.length > 1 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant={panel ? "ghost" : "secondary"}
              size={panel ? "icon-sm" : "sm"}
              aria-label={t("createBranchInGit")}
              title={t("createBranchInGit")}
              disabled={branchBusy}
            >
              <GitBranch className="size-4" /> {panel ? null : t("createBranchInGit")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {gitBranchTargets.map((target) => (
              <DropdownMenuItem key={target.id} onSelect={() => void createBranch(target.id)}>
                {target.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {branchCommand ? (
        <CopyButton value={branchCommand} label={t("createBranch")} icon={GitBranch} iconOnly variant={panel ? "ghost" : "secondary"} />
      ) : null}
      {watchControl}
      {customActions.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant={panel ? "ghost" : "secondary"}
              size={panel ? "icon-sm" : "sm"}
              aria-label={t("customActions")}
              title={t("customActions")}
            >
              <Zap className="size-4" /> {panel ? null : t("customActions")}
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
        variant={panel ? "ghost" : "secondary"}
        size="icon-sm"
        aria-label={t("copyTicketLink")}
        title={t("copyTicketLink")}
        onClick={() => void copy(window.location.href, t("linkCopied"))}
      >
        <Link2 className="size-4" />
      </Button>
      {panel ? null : (
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={t("copyTicketKey")}
          title={t("copyTicketKey")}
          onClick={() => void copy(ticketKey, t("ticketKeyCopied"))}
        >
          <Copy className="size-4" />
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moreTicketActions")}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {panel ? (
            <DropdownMenuItem onSelect={() => void copy(ticketKey, t("ticketKeyCopied"))}>
              <Copy className="size-4" /> {t("copyTicketKey")}
            </DropdownMenuItem>
          ) : null}
          <DayPlanMenuItems workspaceId={workspaceId} sourceType="ticket" sourceId={ticket.id} />
          <DropdownMenuSeparator />
          {/* Type and sprint are edited in the Details column; no duplicate bar here. */}
          <DropdownMenuItem disabled={busy} onSelect={() => void cloneTicket()}>
            {t("cloneTicket")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setMoveOpen(true)}>{t("moveToProject")}</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setArchiveOpen(true)}>
            {t("archiveTicket")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  return (
    <>
      <header className={cn("flex flex-wrap items-center gap-2 border-b border-border pb-3", className)}>
        {/* The side panel shows this trail in its own header row. */}
        {!panel && ticket.parentKey ? (
          <nav aria-label={t("parent")} className="flex basis-full items-center gap-1.5 font-mono text-xs text-muted-foreground">
            <ParentTrail
              ws={ws}
              workspaceId={workspaceId}
              ticketKey={ticketKey}
              parentKey={ticket.parentKey}
              parents={parents}
              canEdit={canEdit}
            />
            <span>{ticketKey}</span>
          </nav>
        ) : null}
        <TypeDot type={ticket.type} color={ticket.typeColor} label={ticket.typeName} />
        {panel || ticket.parentKey ? null : <TicketKey projectKey={ticket.projectKey} number={ticket.number} />}
        <BlockedBadge count={ticket.blocked ? 1 : 0} />
        <InlineTitle value={ticket.title} onSave={onSaveTitle} className="min-w-56 flex-1" heading />
        {panel && actionsSlot ? createPortal(actions, actionsSlot) : actions}
      </header>
      <MoveTicketDialog
        open={moveOpen}
        onOpenChange={setMoveOpen}
        workspaceId={workspaceId}
        ticketKey={ticketKey}
        currentProjectKey={ticket.projectKey}
        onMoved={(newKey) => router.push(`/w/${ws}/tickets/${newKey}`)}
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
            <AlertDialogTitle>{t("archiveTicketTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("archiveTicketBody", { key: ticketKey })}</AlertDialogDescription>
            {ticket.children.length > 0 ? <p className="text-sm">{t("archiveTicketChildren", { count: ticket.children.length })}</p> : null}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                void archiveTicket();
              }}
            >
              {t("archiveTicket")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
