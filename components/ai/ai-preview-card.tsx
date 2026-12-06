"use client";

import { Check, Pencil, Sparkles, X } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { AiDraftLozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

type AiPreviewCardProps = {
  text: string;
  title?: string;
  onAccept?: () => void;
  onEdit?: (text: string) => void;
  onDiscard?: () => void;
  className?: string;
};

type PreviewState = "preview" | "accepted" | "discarded";

/** Bordered, muted block holding unaccepted AI text with Accept / Edit / Discard. */
function AiPreviewCard({ text, title = "AI suggestion", onAccept, onEdit, onDiscard, className }: AiPreviewCardProps) {
  const [draft, setDraft] = React.useState(text);
  const [editing, setEditing] = React.useState(false);
  const [state, setState] = React.useState<PreviewState>("preview");

  React.useEffect(() => {
    setDraft(text);
    setEditing(false);
    setState("preview");
  }, [text]);

  if (state === "discarded") {
    return (
      <div
        data-slot="ai-preview-card"
        className={cn(
          "flex items-center justify-between gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground",
          className,
        )}
      >
        Draft discarded.
        <Button variant="link" onClick={() => setState("preview")}>
          Restore
        </Button>
      </div>
    );
  }

  if (state === "accepted") {
    return (
      <div data-slot="ai-preview-card" className={cn("flex flex-col gap-1.5 rounded-lg border border-border bg-card px-3 py-2", className)}>
        <span className="flex items-center gap-1.5 text-xs font-medium text-primary-strong">
          <Check className="size-4" aria-hidden="true" />
          Added to description
        </span>
        <p className="whitespace-pre-wrap text-sm text-foreground">{draft}</p>
      </div>
    );
  }

  return (
    <div data-slot="ai-preview-card" className={cn("flex flex-col gap-2 rounded-lg border border-border bg-muted p-3", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="size-4 text-primary-strong" aria-hidden="true" />
        <AiDraftLozenge />
        <span className="text-xs font-medium text-foreground">{title}</span>
      </div>
      {editing ? (
        <textarea
          aria-label="Edit AI draft"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="min-h-16 w-full resize-y rounded-lg border border-border bg-card p-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        />
      ) : (
        <p className="whitespace-pre-wrap text-sm text-foreground">{draft}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <>
            <Button
              onClick={() => {
                onEdit?.(draft);
                setEditing(false);
              }}
            >
              Save edit
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setDraft(text);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                onAccept?.();
                setState("accepted");
              }}
            >
              <Check className="size-4" aria-hidden="true" />
              Accept
            </Button>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                onDiscard?.();
                setState("discarded");
              }}
            >
              <X className="size-4" aria-hidden="true" />
              Discard
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export type { AiPreviewCardProps };
export { AiPreviewCard };
