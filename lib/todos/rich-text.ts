import { COMMENT_NODE_TYPES, checkSubset } from "@/lib/comments/rich-text";
import { checkContentJson } from "@/lib/editor/validate-content";

/** Longest plain text one to-do may hold (the same limit as a comment). */
export const TODO_MAX_TEXT = 5000;
/** Longest serialized document, so markup alone cannot grow a row without bound. */
export const TODO_MAX_JSON = 50_000;

/** The comment subset without images: they would need their own upload permissions. */
export const TODO_NODE_TYPES: ReadonlySet<string> = new Set([...COMMENT_NODE_TYPES].filter((type) => type !== "image"));

/** Returns a human-readable problem, or null when the structure is acceptable. Emptiness and length are checked by the service. */
export function checkTodoJson(value: unknown): string | null {
  return checkContentJson(value, { label: "To-do" }) ?? checkSubset(value, "To-do", TODO_NODE_TYPES);
}
