"use client";

import { Ban } from "lucide-react";
import { useTranslations } from "next-intl";
import { REACTION_EMOJI_PALETTE } from "@/lib/projects/reaction-emojis";
import { cn } from "@/lib/utils";

export type ChatEmoji = (typeof REACTION_EMOJI_PALETTE)[number] | null;

type Props = { value: string | null; onSelect: (emoji: ChatEmoji) => void };

/** The same curated set as reactions, plus "none". Shown inline, so it needs no popover. */
export function ProjectChatEmojiGrid({ value, onSelect }: Props) {
  const t = useTranslations("projectChat");
  const choice =
    "flex size-8 items-center justify-center rounded-md text-base outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30 aria-pressed:bg-primary-subtle max-md:size-10";
  return (
    <fieldset className="flex flex-wrap gap-0.5">
      <legend className="sr-only">{t("emoji")}</legend>
      <button type="button" className={cn(choice)} aria-label={t("noEmoji")} aria-pressed={value === null} onClick={() => onSelect(null)}>
        <Ban className="size-4 text-muted-foreground" aria-hidden="true" />
      </button>
      {REACTION_EMOJI_PALETTE.map((emoji) => (
        <button key={emoji} type="button" className={choice} aria-pressed={value === emoji} onClick={() => onSelect(emoji)}>
          {emoji}
        </button>
      ))}
    </fieldset>
  );
}
