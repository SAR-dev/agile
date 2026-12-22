import type { EditorJson } from "@/lib/editor/validate-content";
import type { TodoSourceType } from "./sources";

export type TodoStatus = "open" | "done";

export type TodoView = {
  id: string;
  bodyJson: EditorJson;
  /** Where the item was added from, or null for a typed item. Sourced items show their links as buttons. */
  sourceType: TodoSourceType | null;
  /** ISO time, or null while open. */
  doneAt: string | null;
  /** ISO time with microseconds; with `id` it gives the list order, newest first. */
  createdAt: string;
};

export type TodoPage = { items: TodoView[]; nextCursor: string | null };

/** `alreadyOpen`: reopening was refused because this other open item has the same source. */
export type SetTodoDoneResult = { todo: TodoView; alreadyOpen: boolean };

/** `created` is false when the source already had an open item. */
export type AddSourceTodoResult = { todo: TodoView; created: boolean };
