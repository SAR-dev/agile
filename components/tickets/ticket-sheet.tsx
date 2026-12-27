"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { getTicketViewAction } from "@/app/actions/tickets";
import { ProjectChatLayout } from "@/components/projects/project-chat-layout";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
 */
export function TicketSheet({ workspaceId, ticketKey, open, onOpenChange }: TicketSheetProps) {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  const [data, setData] = React.useState<TicketViewData | null>(null);
  const [failed, setFailed] = React.useState<"unavailable" | "error" | null>(null);
  const [attempt, setAttempt] = React.useState(0);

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
  // Each visit to the sheet starts with the chat closed.
  React.useEffect(() => {
    if (!open) setChatOpen(false);
  }, [open]);
  const chat = data?.chat;
  const about: ChatSubject | null = chat && data && ticketKey ? { kind: "ticket", id: data.ticket.id, label: ticketKey } : null;
  const showChat = chatOpen && about !== null;

  const content = (
    <>
      <SheetHeader className="flex shrink-0 flex-row items-center justify-between border-b border-border px-5 py-3 pr-14">
        <SheetTitle className="font-mono text-sm">{ticketKey ?? t("ticketFallback")}</SheetTitle>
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
        {about ? <TicketSheetAskAi ticket={about} open={showChat} onOpenChange={setChatOpen} /> : null}
        <SheetDescription className="sr-only">{t("ticketDetails")}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1">
        {/* Hidden rather than removed on narrow screens, so typed text survives. */}
        <div className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto", showChat && "hidden md:block")}>
          {!ticketKey ? null : failed === "unavailable" ? (
            <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
              <p role="alert" className="text-sm text-muted-foreground">
                {t("ticketUnavailable")}
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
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
            <div className="px-5 pt-4 pb-8 pr-14">
              <TicketRefreshContext.Provider value={reload}>
                <TicketView {...data} />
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
        {showChat ? <TicketSheetChat ticket={about} onClose={() => setChatOpen(false)} /> : null}
      </div>
    </>
  );

  return (
    <Sheet open={open && Boolean(ticketKey)} onOpenChange={onOpenChange}>
      {/* Fixed header, one scrollable body: only the ticket scrolls, the sheet frame stays put. */}
      <SheetContent
        data-slot="ticket-sheet"
        className={cn("w-full overflow-hidden p-0", showChat ? "sm:max-w-[90%]" : "sm:max-w-[60%]")}
        onEscapeKeyDown={(event) => {
          // The chat's @ list and search claim Escape first.
          if ((event.target as HTMLElement | null)?.dataset.pickerOpen) event.preventDefault();
        }}
      >
        {chat && data ? (
          <ProjectChatLayout workspaceId={workspaceId} workspaceSlug={data.ws} locale={locale} {...chat}>
            {content}
          </ProjectChatLayout>
        ) : (
          content
        )}
      </SheetContent>
    </Sheet>
  );
}
