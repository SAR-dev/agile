"use client";

import { ExternalLink, RefreshCw, X } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { getTicketViewAction } from "@/app/actions/tickets";
import { ProjectChatLayout } from "@/components/projects/project-chat-layout";
import { useWideScreen } from "@/components/projects/use-wide-screen";
import { ShellDock, useShellDock } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { ChatSubject } from "@/lib/ai/reference-types";
import type { TicketViewData } from "@/lib/tickets/view-data";
import { cn } from "@/lib/utils";
import { TicketRefreshContext } from "./ticket-refresh";
import { TicketSheetAskAi, TicketSheetChat } from "./ticket-sheet-chat";
import { TicketView } from "./ticket-view";

type TicketSheetProps = {
  workspaceId: string;
  /** `ENG-42`; null closes the sheet. */
  ticketKey: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * The board, backlog and tickets list open an ticket here. It loads the same
 * `getTicketViewData` the full page uses and renders the same `TicketView`, so the
 * sheet is never a poorer copy of the page.
 *
 * From 768px it docks beside the page, which stays usable, so picking another ticket
 * swaps the content. Below that it is a modal sheet.
 */
export function TicketSheet({ workspaceId, ticketKey, open, onOpenChange }: TicketSheetProps) {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  const [data, setData] = React.useState<TicketViewData | null>(null);
  const [failed, setFailed] = React.useState<"unavailable" | "error" | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  const wide = useWideScreen();
  const { available } = useShellDock();
  const docked = wide && available;
  const panel = useResizableWidth("layout:ticket-width", { defaultWidth: 560, min: 360, max: 960 });
  const openerRef = React.useRef<HTMLElement | null>(null);
  // Focus moves to the docked panel on open and on every ticket swap, so Escape closes it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new ref per ticket re-runs it
  const focusPanel = React.useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && !node.contains(active)) openerRef.current = active;
      node.focus({ preventScroll: true });
    },
    [ticketKey],
  );
  const close = () => {
    openerRef.current?.focus({ preventScroll: true });
    onOpenChange(false);
  };

  // Bumped for every request; a response only applies if it is still the latest one
  // and the sheet is still showing the same ticket.
  const requestRef = React.useRef(0);
  const ticketKeyRef = React.useRef(ticketKey);
  ticketKeyRef.current = ticketKey;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger
  React.useEffect(() => {
    if (!open || !ticketKey) return;
    const request = ++requestRef.current;
    setFailed(null);
    setData(null);
    getTicketViewAction({ workspaceId, key: ticketKey })
      .then((result) => {
        if (request !== requestRef.current) return;
        if (!result.ok) {
          // Missing/forbidden tickets will never load on retry; anything
          // else (network, server) is worth a Retry button.
          setFailed(result.error.code === "not_found" || result.error.code === "forbidden" ? "unavailable" : "error");
          return;
        }
        setData(result.data);
      })
      .catch(() => {
        if (request === requestRef.current) setFailed("error");
      });
    return () => {
      // Invalidate in-flight responses when the ticket, workspace or open state changes.
      requestRef.current += 1;
    };
  }, [open, ticketKey, workspaceId, attempt]);

  /**
   * Re-fetch the ticket after a comment, upload or save. `data` is replaced in place
   * (never set to null first) so the view does not remount and lose typed text.
   */
  const reload = React.useCallback(() => {
    const key = ticketKeyRef.current;
    if (!key) return;
    const request = ++requestRef.current;
    getTicketViewAction({ workspaceId, key })
      .then((result) => {
        if (request !== requestRef.current || key !== ticketKeyRef.current) return;
        if (result.ok) setData(result.data);
      })
      .catch(() => {
        // Keep showing what we have; the next change will try again.
      });
  }, [workspaceId]);

  const locale = useLocale() === "ja" ? "ja" : "en";
  const [chatOpen, setChatOpen] = React.useState(false);
  // Each visit to a ticket starts with the chat closed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ticketKey` is the trigger
  React.useEffect(() => {
    setChatOpen(false);
  }, [open, ticketKey]);
  const chat = data?.chat;
  const about: ChatSubject | null = chat && data && ticketKey ? { kind: "ticket", id: data.ticket.id, label: ticketKey } : null;
  const showChat = chatOpen && about !== null;
  const [actionsSlot, setActionsSlot] = React.useState<HTMLDivElement | null>(null);

  const content = (
    <>
      <div
        className="flex shrink-0 items-center justify-between gap-1 border-b border-border px-5 py-3 pr-14 data-docked:pr-3"
        data-docked={docked || undefined}
      >
        {data?.ticket.parentKey ? (
          <>
            <Link
              href={`/w/${data.ws}/tickets/${data.ticket.parentKey}`}
              aria-label={`${t("parent")}: ${data.ticket.parentKey}`}
              className="font-mono text-sm text-muted-foreground hover:text-foreground hover:underline"
            >
              {data.ticket.parentKey}
            </Link>
            <span aria-hidden="true" className="text-sm text-muted-foreground">
              /
            </span>
          </>
        ) : null}
        {docked ? (
          <h2 className="font-mono text-sm font-semibold">{ticketKey}</h2>
        ) : (
          <SheetTitle className="font-mono text-sm">{ticketKey ?? t("ticketFallback")}</SheetTitle>
        )}
        {ticketKey && data ? (
          // The reading page is the stable URL: open it beside the current view, never in the sheet.
          <Link
            href={`/w/${data.ws}/tickets/${ticketKey}`}
            target="_blank"
            rel="noreferrer"
            aria-label={t("openTicket", { key: ticketKey, title: data.ticket.title })}
            title={t("openTicket", { key: ticketKey, title: data.ticket.title })}
            className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
          </Link>
        ) : null}
        <div ref={setActionsSlot} className="ml-auto flex items-center gap-0.5" />
        {about ? <TicketSheetAskAi ticket={about} open={showChat} onOpenChange={setChatOpen} /> : null}
        {docked ? (
          <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("close")} onClick={close}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        ) : (
          <SheetDescription className="sr-only">{t("ticketDetails")}</SheetDescription>
        )}
      </div>
      <div className="flex min-h-0 flex-1">
        {/* Hidden rather than removed on narrow screens, so typed text survives. */}
        <div className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto", showChat && (docked ? "hidden" : "hidden md:block"))}>
          {!ticketKey ? null : failed === "unavailable" ? (
            <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
              <p role="alert" className="text-sm text-muted-foreground">
                {t("ticketUnavailable")}
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={close}>
                {tc("close")}
              </Button>
            </div>
          ) : failed ? (
            <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
              <p role="alert" className="text-sm text-muted-foreground">
                {t("ticketLoadFailed")}
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={() => setAttempt((count) => count + 1)}>
                <RefreshCw className="size-4" /> {t("tryAgain")}
              </Button>
            </div>
          ) : data ? (
            <div className="@container px-5 pt-4 pb-8">
              <TicketRefreshContext.Provider value={reload}>
                <TicketView {...data} actionsSlot={actionsSlot} />
              </TicketRefreshContext.Provider>
            </div>
          ) : (
            <div aria-busy="true" className="flex flex-col gap-3 px-5 pt-4">
              <span className="sr-only">{t("loadingTicket")}</span>
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-40 w-full rounded-lg border border-border" />
              <Skeleton className="h-28 w-full rounded-lg border border-border" />
            </div>
          )}
        </div>
        {showChat ? <TicketSheetChat ticket={about} fill={docked} onClose={() => setChatOpen(false)} /> : null}
      </div>
    </>
  );

  const body =
    chat && data ? (
      <ProjectChatLayout workspaceId={workspaceId} workspaceSlug={data.ws} locale={locale} {...chat}>
        {content}
      </ProjectChatLayout>
    ) : (
      content
    );

  if (docked) {
    if (!open || !ticketKey) return null;
    return (
      <ShellDock kind="ticket">
        <aside
          ref={focusPanel}
          tabIndex={-1}
          data-slot="ticket-sheet"
          aria-label={t("ticketDetails")}
          style={{ "--ticket-width": `${panel.width}px` } as React.CSSProperties}
          onKeyDown={(event) => {
            // Menus, pickers and the chat's @ list claim Escape first.
            const target = event.target as HTMLElement;
            if (event.key === "Escape" && !event.defaultPrevented && !target.dataset.pickerOpen) close();
          }}
          // Never so wide that the page beside it (and both icon strips) drops under 320px.
          className="sticky top-[var(--banner-height)] flex h-[calc(100dvh-var(--banner-height))] w-[min(var(--ticket-width),60vw,calc(100vw-424px))] shrink-0 flex-col self-start border-l border-border bg-card outline-none"
        >
          <ResizeHandle label={t("resizeTicket")} edge="left" panel={panel} className="absolute inset-y-0 -left-1 z-40 flex" />
          {body}
        </aside>
      </ShellDock>
    );
  }

  return (
    <Sheet open={open && Boolean(ticketKey)} onOpenChange={onOpenChange}>
      {/* Fixed header, one scrollable body: only the ticket scrolls, the sheet frame stays put. */}
      <SheetContent
        data-slot="ticket-sheet"
        className="w-full overflow-hidden p-0 sm:max-w-full"
        onEscapeKeyDown={(event) => {
          // The chat's @ list and search claim Escape first.
          if ((event.target as HTMLElement | null)?.dataset.pickerOpen) event.preventDefault();
        }}
      >
        {body}
      </SheetContent>
    </Sheet>
  );
}
