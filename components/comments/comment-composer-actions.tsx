"use client";

import { Paperclip, Type } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { ToolButton } from "@/components/tickets/comment-primitives";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";

/** Pressing a button here must not blur the editor: the row would unmount before the click lands. */
function keepEditorFocus(event: React.MouseEvent<HTMLElement>) {
  if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
}

/**
 * The composer's action row, shared by the ticket and wiki composers: tools on the left
 * (mention, attach, formatting toggle, submit hint), the character counter, then Cancel and
 * the submit button on the right. Cancel is always here, so an expanded empty composer has a
 * visible way out. The caller decides when the row is shown (see `useFocusWithin`).
 */
export function CommentComposerActions({
  mention,
  onAttach,
  toolbarOpen = false,
  onToggleToolbar,
  compact = false,
  sending,
  length,
  counterFrom,
  counterMax,
  onCancel,
  onSubmit,
  submitLabel,
  canSubmit,
}: {
  /** The `@` button, already wrapped in its popover: the composer owns the mention state. */
  mention: React.ReactNode;
  /** Omit to hide the paperclip (the composer cannot take files). */
  onAttach?: () => void;
  toolbarOpen?: boolean;
  onToggleToolbar?: () => void;
  compact?: boolean;
  sending: boolean;
  /** Current body length; the counter appears from `counterFrom` and turns red past `counterMax`. */
  length: number;
  counterFrom: number;
  counterMax: number;
  onCancel: () => void;
  onSubmit: () => void;
  submitLabel: string;
  canSubmit: boolean;
}) {
  const t = useTranslations("tickets");
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the handler only keeps the editor focused while a button is pressed
    <div data-slot="comment-composer-actions" className="flex items-center gap-1" onMouseDown={keepEditorFocus}>
      {mention}
      {onAttach ? <ToolButton label={t("attachFile")} icon={Paperclip} disabled={sending} onClick={onAttach} /> : null}
      {onToggleToolbar ? (
        <ToolButton label={t("formatting")} icon={Type} active={toolbarOpen} disabled={sending} onClick={onToggleToolbar} />
      ) : null}
      {!compact ? (
        <span className="ml-1 hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
          {t.rich("submitHint", { kbd: (chunks: React.ReactNode) => <Kbd>{chunks}</Kbd> })}
        </span>
      ) : null}
      <div className="flex-1" />
      {length > counterFrom ? (
        <span className={length > counterMax ? "text-xs tabular-nums text-destructive" : "text-xs tabular-nums text-muted-foreground"}>
          {length}/{counterMax}
        </span>
      ) : null}
      <Button type="button" size="sm" variant="ghost" disabled={sending} onClick={onCancel} className="max-md:h-10">
        {t("cancel")}
      </Button>
      <Button
        type="button"
        size="sm"
        disabled={!canSubmit || sending}
        aria-busy={sending || undefined}
        onClick={onSubmit}
        className="max-md:h-10 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
      >
        {sending ? <Spinner className="size-3.5" /> : null}
        {submitLabel}
      </Button>
    </div>
  );
}
