"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { togglePageReactionAction } from "@/app/actions/wiki-pages";
import { ReactionChip, ReactionEmojiPicker } from "@/components/comments/comment-reactions";
import { DEFAULT_REACTION_EMOJIS } from "@/lib/projects/reaction-emojis";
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
  return (
    <section aria-label={t("reactions")} className="flex flex-wrap items-center gap-1.5">
      {withCount.map((reaction) => (
        <ReactionChip
          key={reaction.emoji}
          reaction={reaction}
          disabled={pendingEmojis.has(reaction.emoji)}
          onReact={(emoji) => void toggle(emoji)}
        />
      ))}
      <ReactionEmojiPicker emojis={DEFAULT_REACTION_EMOJIS} label={t("react")} onReact={(emoji) => void toggle(emoji)}>
        {t("react")}
      </ReactionEmojiPicker>
    </section>
  );
}
