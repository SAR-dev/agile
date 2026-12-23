"use client";

import type * as React from "react";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { CommentMeta } from "./comment-meta";

export type CommentRowProps = {
  id: string;
  variant?: "root" | "reply";
  author: { id?: string; name: string; avatarUrl?: string | null };
  createdAt: string;
  editedLabel?: string | null;
  resolvedLabel?: string | null;
  /** A status line under the meta, e.g. who closed the thread. */
  note?: React.ReactNode;
  /** Shows "(deleted)" next to the time; the tombstone text is `deletedText`. */
  deletedLabel?: string | null;
  /** Tombstone: shows this text instead of the body and hides everything below it. */
  deletedText?: string | null;
  /** Anchor quote (wiki) shown above the body. */
  quote?: string | null;
  /** Permalink target: gets the fading highlight. */
  highlighted?: boolean;
  /** Resolved threads read quieter. */
  muted?: boolean;
  /** Body, or the in-place editor. */
  children?: React.ReactNode;
  /** Attachment and reaction chips. */
  extras?: React.ReactNode;
  /** A `CommentActions`. */
  actions?: React.ReactNode;
  /** The reply composer, shown under the action line. */
  composer?: React.ReactNode;
  /** The flat reply list. Rendered outside the row's hover group. */
  replies?: React.ReactNode;
  className?: string;
};

/**
 * One comment, unboxed: avatar left, text right, on the page background. No border, card or ring;
 * rows are separated by whitespace and a thread by one thin line. Every comment surface renders through this.
 */
export function CommentRow({
  id,
  variant = "root",
  author,
  createdAt,
  editedLabel,
  resolvedLabel,
  note,
  deletedLabel,
  deletedText,
  quote,
  highlighted,
  muted,
  children,
  extras,
  actions,
  composer,
  replies,
  className,
}: CommentRowProps) {
  const root = variant === "root";
  return (
    <article
      id={`comment-${id}`}
      data-slot={root ? "comment-item" : "comment-reply"}
      data-highlighted={highlighted || undefined}
      className={cn("comment-row -mx-2 scroll-mt-20 rounded-md px-2", root ? "py-3" : "py-1.5", className)}
    >
      <div className="group/comment flex gap-3">
        <PersonLink id={author.id} className="h-fit shrink-0">
          <UserAvatar id={author.id} name={author.name} src={author.avatarUrl} className={root ? "size-7" : "size-5"} />
        </PersonLink>
        <div className="min-w-0 flex-1">
          <CommentMeta
            name={author.name}
            authorId={author.id}
            createdAt={createdAt}
            editedLabel={editedLabel}
            deletedLabel={deletedLabel}
            resolvedLabel={resolvedLabel}
          />
          {note}
          {deletedText ? (
            <p className="mt-1 text-sm text-muted-foreground italic">{deletedText}</p>
          ) : (
            <>
              {quote ? <p className="mt-1 border-l-2 border-primary/60 pl-2 text-xs text-muted-foreground italic">“{quote}”</p> : null}
              <div className={cn("mt-1 text-sm leading-relaxed break-words", muted && "text-muted-foreground")}>{children}</div>
              {extras}
              {actions}
              {composer ? <div className="mt-2">{composer}</div> : null}
            </>
          )}
        </div>
      </div>
      {replies ? <div className="mt-1 ml-3.5 flex flex-col gap-0.5 border-l border-border pl-5">{replies}</div> : null}
    </article>
  );
}
