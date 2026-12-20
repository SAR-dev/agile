import type { EditorJson } from "@/lib/editor/validate-content";
import type { PageCommentView } from "@/lib/wiki/types";

/** Replies are one level; anything deeper (old data) is flattened into the same list. */
export function flattenReplies(comment: PageCommentView): PageCommentView[] {
  return comment.replies.flatMap((reply) => [reply, ...flattenReplies(reply)]);
}

export function hasDoc(doc: Record<string, unknown> | null | undefined): doc is EditorJson {
  return Boolean(doc && doc.type === "doc" && Array.isArray(doc.content) && doc.content.length > 0);
}

/** Roots newest-first, like issue comments; replies stay oldest-first inside each thread. */
export const sortRoots = (list: PageCommentView[]) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
