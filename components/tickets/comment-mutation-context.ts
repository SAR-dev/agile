"use client";

import * as React from "react";
import type { CommentNode } from "@/lib/comments/read-model";

/**
 * Comment writes return the touched node; the thread patches that node into
 * its local state instead of reloading the whole ticket view. Defined here so
 * `CommentItem` can consume it without a circular import with `CommentThread`.
 */
export type CommentMutationApi = {
  applyNode: (node: CommentNode) => void;
  /** Deletion returns only an id, so mark the tombstone locally. */
  markDeleted: (id: string) => void;
};

export const CommentMutationContext = React.createContext<CommentMutationApi | null>(null);

export function useCommentMutation() {
  return React.useContext(CommentMutationContext);
}
