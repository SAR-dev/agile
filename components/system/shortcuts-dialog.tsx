"use client";

import { Keyboard } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";

type Shortcut = { label: string; keys: string[] };
type ShortcutGroup = { title: string; shortcuts: Shortcut[] };

const GROUPS: ShortcutGroup[] = [
  {
    title: "General",
    shortcuts: [
      { label: "Show keyboard shortcuts", keys: ["?"] },
      { label: "Search everything", keys: ["⌘", "K"] },
      { label: "Create issue", keys: ["C"] },
    ],
  },
  {
    title: "Navigation",
    shortcuts: [
      { label: "Go to board", keys: ["G", "B"] },
      { label: "Go to my issues", keys: ["G", "I"] },
      { label: "Go to wiki", keys: ["G", "W"] },
    ],
  },
  {
    title: "Issue actions",
    shortcuts: [
      { label: "Assign to me", keys: ["A"] },
      { label: "Change status", keys: ["S"] },
      { label: "Copy issue key", keys: ["Y"] },
      { label: "Close panel", keys: ["Esc"] },
    ],
  },
];

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function ShortcutsDialog({ className }: { className?: string }) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Keyboard shortcuts" className={className}>
          <Keyboard className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Press <Kbd>?</Kbd> anywhere outside a text field to show or hide this list.
          </DialogDescription>
        </DialogHeader>
        <div data-slot="shortcuts-groups" className="grid gap-5 sm:grid-cols-2">
          {GROUPS.map((group) => (
            <div key={group.title} data-slot="shortcuts-group" className="flex flex-col gap-1">
              <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</h3>
              {group.shortcuts.map((shortcut) => (
                <div key={shortcut.label} className="flex h-8 items-center justify-between gap-3 border-b border-border last:border-0">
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
