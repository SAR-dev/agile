"use client";

import { Cat, Maximize2, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { chatSampleTicketAction } from "@/app/actions/project-chat";
import { ShellDock, ShellTopbarSlot } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip } from "@/components/ui/tooltip";
import { ProjectChat } from "./project-chat";
import { ProjectChatActions } from "./project-chat-actions";

/** From 1024px the chat is a column beside the page; below that it slides over it. */
const DOCK_QUERY = "(min-width: 64rem)";

function subscribeDock(onChange: () => void) {
  const query = window.matchMedia?.(DOCK_QUERY);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

const canDock = () => Boolean(window.matchMedia?.(DOCK_QUERY).matches);

type ProjectChatPanelProps = {
  workspaceSlug: string;
  projectKey: string;
};

export function ProjectChatPanel({ workspaceSlug, projectKey }: ProjectChatPanelProps) {
  const t = useTranslations("projectChat");
  const pathname = usePathname();
  const dockable = React.useSyncExternalStore(subscribeDock, canDock, () => false);
  const panel = useResizableWidth("layout:chat-width", { defaultWidth: 380, min: 320, max: 520 });
  const trigger = React.useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = React.useState(false);
  // The docked column stays while you move around the project; the slide-over covers the page, so it closes.
  const [lastPath, setLastPath] = React.useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    if (!dockable) setOpen(false);
  }
  const chatPath = `/w/${workspaceSlug}/p/${projectKey}/chat`;
  const [sampleTicketKey, setSampleTicketKey] = React.useState<string | null>(null);

  // Looked up only once the panel is opened. A failure keeps the generic suggestion.
  React.useEffect(() => {
    if (!isOpen) return;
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

  // The full-page view already is the chat.
  if (pathname === chatPath) return null;

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const button = (
    <Button
      ref={trigger}
      type="button"
      variant={dockable && isOpen ? "subtle" : "secondary"}
      size="icon"
      aria-label={t("askAi")}
      aria-expanded={dockable ? isOpen : undefined}
      onClick={dockable ? () => setOpen(!isOpen) : undefined}
      className="ask-ai-button"
    >
      <Cat className="ask-ai-cat size-4" aria-hidden="true" />
    </Button>
  );

  const fullPageLink = (
    <Button asChild variant="ghost" size={dockable ? "icon-sm" : "sm"}>
      <Link href={chatPath} onClick={() => setOpen(false)}>
        <Maximize2 className="size-4" aria-hidden="true" />{" "}
        <span className={dockable ? "sr-only" : "sr-only sm:not-sr-only"}>{t("openFullPage")}</span>
      </Link>
    </Button>
  );

  const chat = (
    <div className="min-h-0 flex-1 overflow-hidden">
      <ProjectChat sampleTicketKey={sampleTicketKey} />
    </div>
  );

  if (dockable) {
    return (
      <>
        <ShellTopbarSlot>
          <Tooltip label={t("askAi")}>{button}</Tooltip>
        </ShellTopbarSlot>
        {isOpen ? (
          <ShellDock>
            <aside
              aria-label={t("title")}
              style={{ width: panel.width }}
              onKeyDown={(event) => {
                // Menus and the @ picker claim Escape first.
                const target = event.target as HTMLElement;
                if (event.key === "Escape" && !event.defaultPrevented && !target.dataset.pickerOpen) close();
              }}
              className="sticky top-[var(--banner-height)] flex h-[calc(100dvh-var(--banner-height))] shrink-0 flex-col self-start border-l border-border bg-card"
            >
              <ResizeHandle label={t("resizePanel")} edge="left" panel={panel} className="absolute inset-y-0 -left-1 z-40 flex" />
              <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
                <h2 className="min-w-0 truncate text-sm font-semibold">{t("title")}</h2>
                <div className="flex shrink-0 items-center gap-1">
                  <ProjectChatActions />
                  <Tooltip label={t("openFullPage")}>{fullPageLink}</Tooltip>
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
      <Sheet open={isOpen} onOpenChange={setOpen}>
        <Tooltip label={t("askAi")}>
          <SheetTrigger asChild>{button}</SheetTrigger>
        </Tooltip>
        <SheetContent
          onEscapeKeyDown={(event) => {
            if ((event.target as HTMLElement | null)?.dataset.pickerOpen) event.preventDefault();
          }}
          side="right"
          className="w-full sm:max-w-[30rem]"
        >
          <SheetHeader className="flex flex-row items-center justify-between gap-2 pr-12">
            <SheetTitle className="min-w-0 truncate text-base">{t("title")}</SheetTitle>
            <div className="flex shrink-0 items-center gap-1">
              <ProjectChatActions />
              {fullPageLink}
            </div>
          </SheetHeader>
          {chat}
        </SheetContent>
      </Sheet>
    </ShellTopbarSlot>
  );
}
