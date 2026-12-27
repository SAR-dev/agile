"use client";

import { ChevronDown, SquarePen, Ticket, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ticketContextAction } from "@/app/actions/project-chat";
import { Button } from "@/components/ui/button";
import type { ChatSubject, TicketContextView } from "@/lib/ai/reference-types";
import { cn } from "@/lib/utils";
import { useProjectChat } from "./project-chat-provider";

/** The ticket on screen beside the chat, when there is one. */
export const ChatPageTicketContext = React.createContext<ChatSubject | null>(null);

/** Offered when the ticket on screen is not what the conversation is about. */
export function NewTicketChat() {
  const t = useTranslations("projectChat");
  const ticket = React.useContext(ChatPageTicketContext);
  const { subject, status, newChatAbout } = useProjectChat();
  if (!ticket || status !== "ready" || subject?.id === ticket.id) return null;
  return (
    <div className="flex shrink-0 border-b border-border px-3 py-1.5 sm:px-4">
      <Button type="button" variant="secondary" size="sm" onClick={() => newChatAbout(ticket)}>
        <SquarePen className="size-3.5" aria-hidden="true" /> {t("context.newChat")}
      </Button>
    </div>
  );
}

/** The chip above the message box: what the AI reads for this ticket chat, with a way to remove it. */
export function TicketContextChip({ disabled }: { disabled: boolean }) {
  const t = useTranslations("projectChat.context");
  const { subject, status, workspaceSlug, projectKey, finishedCount, removeSubject } = useProjectChat();
  const [loaded, setLoaded] = React.useState<{ id: string; view: TicketContextView | null } | null>(null);
  const [open, setOpen] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const id = subject?.id;

  // Read again after each reply, since comments and links may have changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `finishedCount` is the trigger
  React.useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void ticketContextAction({ ws: workspaceSlug, projectKey, ticketId: id })
      .then((result) => {
        if (!cancelled) setLoaded({ id, view: result.ok ? result.data : null });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ id, view: null });
      });
    return () => {
      cancelled = true;
    };
  }, [id, workspaceSlug, projectKey, finishedCount]);

  if (!subject || status !== "ready") return null;
  const view = loaded?.id === subject.id ? loaded.view : null;
  const unavailable = loaded?.id === subject.id && !view;
  const others = view?.items.filter((item) => item.id !== subject.id) ?? [];
  const tickets = others.filter((item) => item.kind === "ticket").length;
  const pages = others.length - tickets;
  const counts = [tickets ? t("tickets", { count: tickets }) : "", pages ? t("pages", { count: pages }) : ""].filter(Boolean);
  const label = counts.length ? `${subject.label} + ${counts.join(t("separator"))}` : subject.label;

  return (
    <div className="px-1 pb-1.5 text-xs">
      <div className="flex w-fit max-w-full items-center gap-1 rounded-md bg-muted py-0.5 pr-1 pl-2">
        <Ticket className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <button type="button" aria-expanded={open} className="flex min-w-0 items-center gap-1" onClick={() => setOpen(!open)}>
          <span className="truncate">{label}</span>
          <ChevronDown className={cn("size-3 shrink-0", open && "rotate-180")} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t("remove")}
          title={t("remove")}
          disabled={disabled}
          onClick={() => {
            setFailed(false);
            void removeSubject().then((saved) => setFailed(!saved));
          }}
          className="rounded p-0.5 hover:bg-background disabled:opacity-50"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      </div>
      {failed ? (
        <p role="alert" className="pt-1 text-destructive">
          {t("removeError")}
        </p>
      ) : null}
      {unavailable ? <p className="pt-1 text-muted-foreground">{t("unavailable")}</p> : null}
      {view && (view.cut.length > 0 || view.commentsCut) ? (
        <p className="pt-1 text-muted-foreground">
          {view.cut.length > 0 ? t("cut", { names: view.cut.join(", ") }) : null}
          {view.commentsCut ? ` ${t("commentsCut")}` : null}
        </p>
      ) : null}
      {open && view ? (
        <ul aria-label={t("list")} className="mt-1 max-h-32 overflow-y-auto">
          {view.items.map((item) => (
            <li key={item.id} className="truncate py-0.5">
              <Link href={`/w/${workspaceSlug}/${item.path}`} className="underline underline-offset-2">
                {item.label}
              </Link>
              {item.kind === "ticket" ? <span className="text-muted-foreground"> {item.detail}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
