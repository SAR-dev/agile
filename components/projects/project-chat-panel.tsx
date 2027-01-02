"use client";

import { X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { chatSampleTicketAction } from "@/app/actions/project-chat";
import { ShellDock, ShellTopbarSlot, useShellDock } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip } from "@/components/ui/tooltip";
import type { ChatSubject } from "@/lib/ai/reference-types";
import { ProjectChat } from "./project-chat";
import { ProjectChatActions } from "./project-chat-actions";
import { ProjectChatFull } from "./project-chat-full";
import { useProjectChat } from "./project-chat-provider";
import { ChatPageSubjectContext } from "./project-chat-subject";
import { ProjectChatTitle } from "./project-chat-title";
import { useWideScreen } from "./use-wide-screen";

type ProjectChatPanelProps = {
  workspaceSlug: string;
  projectKey: string | null;
  projectName?: string;
  /** Set on a ticket or wiki page: opening the chat there continues the chat about it. */
  subject?: ChatSubject;
};

export function ProjectChatPanel({ workspaceSlug, projectKey, projectName, subject }: ProjectChatPanelProps) {
  const t = useTranslations("projectChat");
  const pathname = usePathname();
  const dockable = useWideScreen();
  // A docked ticket takes this column; the chat stays open in state and returns when the ticket closes.
  const { ticketDocked } = useShellDock();
  const panel = useResizableWidth("layout:chat-width", { defaultWidth: 380, min: 320, max: 520 });
  const trigger = React.useRef<HTMLButtonElement>(null);
  const { chat: conversation, openAbout, panelWasOpen, rememberPanel, assistantName } = useProjectChat();
  const [isOpen, setOpenState] = React.useState(() => Boolean(subject) && dockable && panelWasOpen());
  const setOpen = (open: boolean) => {
    if (subject) {
      rememberPanel(open);
      if (open) openAbout(subject);
    }
    setOpenState(open);
  };

  // Left open on another ticket or page: a conversation not yet started follows along; a started one stays.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when arriving on a ticket or page
  React.useEffect(() => {
    if (subject && isOpen && conversation.messages.length === 0) openAbout(subject);
  }, [subject?.id]);
  const [isFull, setFull] = React.useState(false);
  // The docked column stays while you move around the project; the slide-over and full screen cover the page, so they close.
  const location = `${pathname}?${useSearchParams().toString()}`;
  const [last, setLast] = React.useState({ pathname, location });
  if (last.location !== location) {
    setLast({ pathname, location });
    if (!dockable && last.pathname !== pathname) setOpen(false);
    setFull(false);
  }
  const title = assistantName ?? t("generalTitle");
  const askLabel = assistantName ? t("askNamed", { name: assistantName }) : t("askAi");
  const [sampleTicketKey, setSampleTicketKey] = React.useState<string | null>(null);

  // A navigation link to the page already underneath changes no address, but should still uncover it.
  React.useEffect(() => {
    if (!isFull) return;
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if ((event.target as Element).closest("nav a[href], header a[href]")) setFull(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [isFull]);

  // Looked up only once the panel is opened. A failure keeps the generic suggestion.
  React.useEffect(() => {
    if (!isOpen || !projectKey) return;
    let cancelled = false;
    void chatSampleTicketAction({ ws: workspaceSlug, projectKey })
      .then((result) => {
        if (!cancelled && result.ok) setSampleTicketKey(result.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOpen, workspaceSlug, projectKey]);

  // The full screen chat's own address already is the chat.
  if (pathname === `/w/${workspaceSlug}/chat`) return null;

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const openFull = () => {
    if (!dockable) setOpen(false);
    setFull(true);
  };

  const closeFull = () => {
    setFull(false);
    trigger.current?.focus();
  };

  const full = isFull ? (
    <ChatPageSubjectContext.Provider value={subject ?? null}>
      <ProjectChatFull workspaceSlug={workspaceSlug} initialProjectKey={projectKey} onBack={closeFull} />
    </ChatPageSubjectContext.Provider>
  ) : null;

  const button = (
    <Button
      ref={trigger}
      type="button"
      variant={dockable && isOpen ? "subtle" : "secondary"}
      size="sm"
      aria-expanded={dockable ? isOpen : undefined}
      onClick={
        dockable
          ? () => {
              setFull(false);
              setOpen(isFull || !isOpen);
            }
          : undefined
      }
    >
      <span className="max-w-32 truncate sm:max-w-56">{askLabel}</span>
    </Button>
  );

  const project = projectKey ? (
    <span className="shrink-0 font-mono text-xs text-muted-foreground" title={projectName ?? projectKey}>
      {projectKey}
    </span>
  ) : null;

  const chat = (
    <div className="min-h-0 flex-1 overflow-hidden">
      <ChatPageSubjectContext.Provider value={subject ?? null}>
        <ProjectChat sampleTicketKey={sampleTicketKey} />
      </ChatPageSubjectContext.Provider>
    </div>
  );

  if (dockable) {
    return (
      <>
        <ShellTopbarSlot>{ticketDocked ? null : button}</ShellTopbarSlot>
        {full}
        {/* Unmounted under the full screen view, so only one composer exists; the draft is in the provider. */}
        {isOpen && !isFull && !ticketDocked ? (
          <ShellDock>
            <aside
              aria-label={title}
              style={{ "--chat-width": `${panel.width}px` } as React.CSSProperties}
              onKeyDown={(event) => {
                // Menus and the @ picker claim Escape first.
                const target = event.target as HTMLElement;
                if (event.key === "Escape" && !event.defaultPrevented && !target.dataset.pickerOpen) close();
              }}
              className="sticky top-[calc(44px+var(--banner-height))] flex w-80 lg:w-[var(--chat-width)] h-[calc(100dvh-44px-var(--banner-height))] shrink-0 flex-col self-start border-l border-border bg-card"
            >
              <ResizeHandle label={t("resizePanel")} edge="left" panel={panel} className="absolute inset-y-0 -left-1 z-40 hidden lg:flex" />
              <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
                <ProjectChatTitle />
                <div className="flex shrink-0 items-center gap-1">
                  {project}
                  <ProjectChatActions onOpenFullPage={openFull} quick />
                  <Tooltip label={t("closePanel")}>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t("closePanel")} onClick={close}>
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </Tooltip>
                </div>
              </div>
              {chat}
            </aside>
          </ShellDock>
        ) : null}
      </>
    );
  }

  return (
    <ShellTopbarSlot>
      {full}
      <Sheet open={isOpen} onOpenChange={setOpen}>
        <SheetTrigger asChild>{button}</SheetTrigger>
        <SheetContent
          onEscapeKeyDown={(event) => {
            if ((event.target as HTMLElement | null)?.dataset.pickerOpen) event.preventDefault();
          }}
          side="right"
          className="w-full sm:max-w-[30rem]"
        >
          <SheetHeader className="flex flex-row items-center justify-between gap-2 pr-12">
            <SheetTitle className="sr-only">{title}</SheetTitle>
            <ProjectChatTitle />
            <div className="flex shrink-0 items-center gap-1">
              {project}
              <ProjectChatActions onOpenFullPage={openFull} quick />
            </div>
          </SheetHeader>
          {chat}
        </SheetContent>
      </Sheet>
    </ShellTopbarSlot>
  );
}
