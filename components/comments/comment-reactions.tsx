"use client";

import { SmilePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ACTION_BUTTON } from "./comment-actions";

/** Borderless pill used for reactions, attachments and pending files. */
export const CHIP =
  "inline-flex h-7 max-md:h-9 pointer-coarse:h-11 max-w-56 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30";
const CHIP_ACTIVE = "bg-primary/10 text-primary hover:bg-primary/15";

export function ReactionChip({
  reaction,
  onReact,
  disabled,
}: {
  reaction: { emoji: string; count: number; reacted?: boolean };
  onReact: (emoji: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("issues");
  return (
    <button
      type="button"
      disabled={disabled}
      aria-busy={disabled || undefined}
      aria-label={t("reactAria", { emoji: reaction.emoji, count: reaction.count })}
      aria-pressed={reaction.reacted}
      onClick={() => onReact(reaction.emoji)}
      className={cn(CHIP, reaction.reacted && CHIP_ACTIVE)}
    >
      <span aria-hidden="true">{reaction.emoji}</span> {reaction.count}
    </button>
  );
}

/** "React" action in the action line; opens a horizontal emoji grid. */
export function ReactionEmojiPicker({
  emojis,
  disabled,
  onReact,
  label,
  children,
}: {
  label?: string;
  children?: React.ReactNode;
  emojis: readonly string[];
  disabled?: boolean;
  onReact: (emoji: string) => void;
}) {
  const t = useTranslations("issues");
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={label ?? t("reactToComment")}
          disabled={disabled}
          className={ACTION_BUTTON}
        >
          <SmilePlus className="size-3.5" />
          {children} {t("react")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-1.5">
        <div className="flex max-w-60 flex-wrap gap-1">
          {emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              disabled={disabled}
              aria-label={t("reactWithEmoji", { emoji })}
              className="flex size-10 max-md:size-11 items-center justify-center rounded-md text-xl outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
              onClick={() => {
                setOpen(false);
                onReact(emoji);
              }}
            >
              <span aria-hidden="true">{emoji}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
