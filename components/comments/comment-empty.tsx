"use client";

import type * as React from "react";

/** One muted line with an optional action. Replaces the dashed empty-state card for comments. */
export function CommentEmpty({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div data-slot="comment-empty" className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <p className="text-sm text-muted-foreground">{title}</p>
      {action}
    </div>
  );
}
