"use client";

import { Keyboard } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { isInDialog, isTypingTarget } from "@/lib/client/is-typing-target";

type Shortcut = { label: string; keys: string[] };
type ShortcutGroup = { title: string; shortcuts: Shortcut[] };

function ShortcutsDialog({ className, hideTrigger = false }: { className?: string; hideTrigger?: boolean }) {
  const t = useTranslations("system");
  const ts = useTranslations("shell");
  const [open, setOpen] = React.useState(false);

  const groups: ShortcutGroup[] = [
    {
      title: t("shortcuts.groups.general"),
      shortcuts: [
        { label: t("shortcuts.items.showShortcuts"), keys: ["?"] },
        { label: ts("searchOrJump"), keys: ["⌘", "K"] },
        { label: ts("searchOrJump"), keys: ["/"] },
        { label: ts("createTicket"), keys: ["C"] },
        { label: t("shortcuts.items.editPage"), keys: ["E"] },
        { label: t("shortcuts.items.comment"), keys: ["M"] },
        { label: t("shortcuts.items.closeDialog"), keys: ["Esc"] },
        { label: t("shortcuts.items.focusFormatting"), keys: ["Alt", "F10"] },
      ],
    },
    {
      title: t("shortcuts.groups.navigation"),
      shortcuts: [
        { label: ts("goToHome"), keys: ["G", "H"] },
        { label: ts("goToBoard"), keys: ["G", "B"] },
        { label: ts("goToTickets"), keys: ["G", "I"] },
        { label: ts("goToEpics"), keys: ["G", "E"] },
        { label: ts("goToSprints"), keys: ["G", "S"] },
        { label: ts("goToRoadmap"), keys: ["G", "R"] },
        { label: ts("goToWiki"), keys: ["G", "W"] },
        { label: ts("goToDashboard"), keys: ["G", "D"] },
        { label: ts("goToNotifications"), keys: ["G", "N"] },
      ],
    },
    {
      title: t("shortcuts.groups.dragging"),
      shortcuts: [
        { label: t("shortcuts.items.pickUpCard"), keys: ["Space"] },
        { label: t("shortcuts.items.moveCard"), keys: ["↑", "↓", "←", "→"] },
        { label: t("shortcuts.items.cancelDrag"), keys: ["Esc"] },
      ],
    },
  ];

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target) || isInDialog(event.target))
        return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {hideTrigger ? null : (
        <DialogTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t("shortcuts.title")} className={className}>
            <Keyboard className="size-4" />
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
          <DialogDescription>
            {t.rich("shortcuts.description", { kbd: (chunks: React.ReactNode) => <Kbd>{chunks}</Kbd> })}
          </DialogDescription>
        </DialogHeader>
        <div data-slot="shortcuts-groups" className="grid gap-5 sm:grid-cols-2">
          {groups.map((group) => (
            <div key={group.title} data-slot="shortcuts-group" className="flex flex-col gap-1">
              <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</h3>
              {group.shortcuts.map((shortcut) => (
                <div
                  key={`${shortcut.label}:${shortcut.keys.join("+")}`}
                  className="flex h-8 items-center justify-between gap-3 border-b border-border last:border-0"
                >
                  <span className="text-sm">{shortcut.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {shortcut.keys.map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { ShortcutsDialog };
