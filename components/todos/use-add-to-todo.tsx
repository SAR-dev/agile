"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addSourceTodoAction } from "@/app/actions/todos";
import { buttonVariants } from "@/components/ui/button";
import type { TodoSourceType } from "@/lib/todos/sources";

/** The one-click "Add to to-do" used by tickets, wiki pages and both kinds of comment. */
export function useAddToTodo(workspaceId: string) {
  const t = useTranslations("todos");
  const [adding, setAdding] = React.useState(false);

  const addToTodo = async (sourceType: TodoSourceType, sourceId: string) => {
    if (adding) return;
    setAdding(true);
    try {
      const result = await addSourceTodoAction({ workspaceId, sourceType, sourceId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      const { todo, created } = result.data;
      // These actions only render under `/w/[ws]/…`, so the slug is in the address.
      const slug = window.location.pathname.split("/")[2] ?? "";
      toast.success(t(created ? "added" : "alreadyAdded"), {
        action: (
          <Link
            href={`/w/${slug}/todos?edit=${todo.id}`}
            className={buttonVariants({ variant: "secondary", size: "sm", className: "ml-auto" })}
          >
            {t("editLink")}
          </Link>
        ),
      });
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setAdding(false);
    }
  };

  return { addToTodo, adding };
}
