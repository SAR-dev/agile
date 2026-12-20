"use client";

import { SmilePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { togglePageReactionAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DEFAULT_REACTION_EMOJIS } from "@/lib/projects/reaction-emojis";
import { cn } from "@/lib/utils";
import type { PageReactionView } from "@/lib/wiki/types";

/** Whole-page emoji reactions with toggle counts. */
export function PageReactions({
  workspaceId,
  spaceKey,
  pageId,
  reactions: initial,
}: {
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  reactions: PageReactionView[];
}) {
  const t = useTranslations("wikiPage");
  const [reactions, setReactions] = React.useState(initial);
  const [pendingEmojis, setPendingEmojis] = React.useState<ReadonlySet<string>>(new Set());
  React.useEffect(() => setReactions(initial), [initial]);

  const toggle = async (emoji: string) => {
    if (pendingEmojis.has(emoji)) return;
    setPendingEmojis((current) => new Set(current).add(emoji));
    try {
      const result = await togglePageReactionAction({ workspaceId, spaceKey, pageId, emoji });
      if (result.ok) setReactions(result.data);
      else toast.error(result.error.message);
    } finally {
      setPendingEmojis((current) => {
        const next = new Set(current);
        next.delete(emoji);
        return next;
      });
    }
  };

  const withCount = reactions.filter((reaction) => reaction.count > 0);
  const pill = (emoji: string, count: number, reacted: boolean) => (
    <button
      key={emoji}
      type="button"
      aria-pressed={reacted}
      disabled={pendingEmojis.has(emoji)}
      aria-busy={pendingEmojis.has(emoji) || undefined}
      aria-label={t("reactWith", { emoji })}
      onClick={() => void toggle(emoji)}
      className={cn(
        "flex h-7 items-center gap-1 rounded-full border px-2 text-xs transition-colors pointer-coarse:h-11 pointer-coarse:px-3",
        reacted ? "border-primary/30 bg-primary-subtle text-primary-strong" : "border-border bg-card text-muted-foreground hover:bg-accent",
      )}
    >
      <span aria-hidden="true">{emoji}</span>
      {count > 0 ? <span className="font-mono tabular-nums">{count}</span> : null}
    </button>
  );

  return (
    <section aria-label={t("reactions")} className="flex flex-wrap items-center gap-1.5">
      {withCount.map((reaction) => pill(reaction.emoji, reaction.count, reaction.reacted))}
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground pointer-coarse:h-11">
            <SmilePlus className="size-4" aria-hidden="true" /> {t("react")}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="flex w-auto flex-wrap gap-1.5 p-2">
          {DEFAULT_REACTION_EMOJIS.map((emoji) => {
            const found = reactions.find((reaction) => reaction.emoji === emoji);
            return pill(emoji, found?.count ?? 0, found?.reacted ?? false);
          })}
        </PopoverContent>
      </Popover>
    </section>
  );
}
