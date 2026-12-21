"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createTodoAction, deleteTodoAction, listTodosAction, setTodoDoneAction, updateTodoAction } from "@/app/actions/todos";
import type { EditorJson } from "@/lib/editor/validate-content";
import type { TodoPage, TodoStatus, TodoView } from "@/lib/todos/types";

/** Newest first, the same order the server returns. */
function insert(items: TodoView[], todo: TodoView): TodoView[] {
  return [...items.filter((item) => item.id !== todo.id), todo].sort((a, b) =>
    `${b.createdAt}_${b.id}`.localeCompare(`${a.createdAt}_${a.id}`),
  );
}

/**
 * Keeps a moved item inside the loaded window: one older than the last loaded row
 * of a list with more pages is left for "Load more", which would list it again.
 */
function place(page: TodoPage, todo: TodoView): TodoPage {
  const last = page.items.at(-1);
  if (page.nextCursor && last && todo.createdAt < last.createdAt) return page;
  return { ...page, items: insert(page.items, todo) };
}

function without(page: TodoPage, id: string): TodoPage {
  return { ...page, items: page.items.filter((item) => item.id !== id) };
}

export function useTodoList(workspaceId: string, initialOpen: TodoPage, initialDone: TodoPage) {
  const t = useTranslations("todos");
  const [open, setOpen] = React.useState(initialOpen);
  const [done, setDone] = React.useState(initialDone);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState<TodoStatus | null>(null);

  const add = async (bodyJson: EditorJson) => {
    const result = await createTodoAction({ workspaceId, bodyJson });
    if (!result.ok) return result.error.message;
    setOpen((page) => ({ ...page, items: insert(page.items, result.data) }));
    return null;
  };

  const save = async (todoId: string, bodyJson: EditorJson) => {
    const result = await updateTodoAction({ workspaceId, todoId, bodyJson });
    if (!result.ok) return result.error.message;
    const replace = (page: TodoPage) => ({ ...page, items: page.items.map((item) => (item.id === todoId ? result.data : item)) });
    setOpen(replace);
    setDone(replace);
    return null;
  };

  /** Runs one row change at a time and reports failures as a toast. */
  const run = async (todoId: string, change: () => Promise<void>) => {
    setBusyId(todoId);
    try {
      await change();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const toggle = (todoId: string, isDone: boolean) =>
    run(todoId, async () => {
      const result = await setTodoDoneAction({ workspaceId, todoId, done: isDone });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      const { todo, alreadyOpen } = result.data;
      if (alreadyOpen) {
        // The done item stays done; take the person to the open one.
        setOpen((page) => ({ ...page, items: insert(page.items, todo) }));
        toast(t("alreadyOpen"));
        requestAnimationFrame(() => document.getElementById(`todo-${todo.id}`)?.focus());
        return;
      }
      if (todo.doneAt) {
        setOpen((page) => without(page, todo.id));
        setDone((page) => place(page, todo));
      } else {
        setDone((page) => without(page, todo.id));
        setOpen((page) => place(page, todo));
      }
    });

  const remove = (todoId: string) =>
    run(todoId, async () => {
      const result = await deleteTodoAction({ workspaceId, todoId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setOpen((page) => without(page, todoId));
      setDone((page) => without(page, todoId));
      toast.success(t("deleted"));
    });

  const loadMore = async (status: TodoStatus) => {
    const cursor = (status === "open" ? open : done).nextCursor;
    if (!cursor) return;
    setLoading(status);
    try {
      const result = await listTodosAction({ workspaceId, status, cursor });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      (status === "open" ? setOpen : setDone)((page) => ({
        items: result.data.items.reduce(insert, page.items),
        nextCursor: result.data.nextCursor,
      }));
    } catch {
      toast.error(t("loadFailed"));
    } finally {
      setLoading(null);
    }
  };

  return { open, done, busyId, loading, add, save, toggle, remove, loadMore };
}
