"use client";

import { Copy, GitBranch, Link2, ListTodo, MoreHorizontal, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { archiveTicketAction, cloneTicketAction } from "@/app/actions/tickets";
import { DayPlanMenuItems } from "@/components/day-plan/day-plan-menu-items";
import { BlockedBadge } from "@/components/tickets/blocked-badge";
import { InlineTitle } from "@/components/tickets/inline-title";
import { MoveTicketDialog } from "@/components/tickets/move-ticket-dialog";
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
  className?: string;
}) {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  const tt = useTranslations("todos");
  const { addToTodo, adding } = useAddToTodo(workspaceId);
  const _tm = useTranslations("dayPlan");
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
      {branchCommand ? (
        <CopyButton
          value={branchCommand}
          label={t("createBranch")}
          icon={GitBranch}
          iconOnly={panel}
          variant={panel ? "ghost" : "secondary"}
        />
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
          <DropdownMenuItem disabled={adding} onSelect={() => void addToTodo("ticket", ticket.id)}>
            <ListTodo className="size-4" /> {tt("addToTodo")}
          </DropdownMenuItem>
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
            <Link href={`/w/${ws}/tickets/${ticket.parentKey}`} className="hover:text-foreground hover:underline">
              {ticket.parentKey}
            </Link>
            <span aria-hidden="true">/</span>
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
