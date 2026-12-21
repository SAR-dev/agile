"use client";

import { ListTodo } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CollapsibleSection, CollapsibleSectionGroup } from "@/components/disclosure/collapsible-section";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import type { TodoPage, TodoStatus, TodoView } from "@/lib/todos/types";
import { TodoEditor } from "./todo-editor";
import { TodoRow } from "./todo-row";
import { useTodoList } from "./use-todo-list";

export function TodosClient({
  workspaceId,
  initialOpen,
  initialDone,
  editId,
}: {
  workspaceId: string;
  initialOpen: TodoPage;
  initialDone: TodoPage;
  /** Item that starts in edit mode. */
  editId?: string;
}) {
  const t = useTranslations("todos");
  const list = useTodoList(workspaceId, initialOpen, initialDone);
  const [deleting, setDeleting] = React.useState<string | null>(null);

  const rows = (items: TodoView[], label: string) => (
    <ul aria-label={label} className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
      {items.map((todo) => (
        <TodoRow
          key={todo.id}
          workspaceId={workspaceId}
          todo={todo}
          busy={list.busyId !== null}
          startEditing={todo.id === editId}
          onToggle={(done) => void list.toggle(todo.id, done)}
          onSave={(doc) => list.save(todo.id, doc)}
          onDelete={() => setDeleting(todo.id)}
        />
      ))}
    </ul>
  );

  const more = (status: TodoStatus, page: TodoPage) =>
    page.nextCursor ? (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={list.loading !== null}
        onClick={() => void list.loadMore(status)}
      >
        {list.loading === status ? <Spinner className="size-3.5" /> : null}
        {t("loadMore")}
      </Button>
    ) : null;

  return (
    <>
      <TodoEditor workspaceId={workspaceId} ariaLabel={t("newAria")} submitLabel={t("add")} onSave={list.add} />
      <div className="flex flex-col gap-2">
        {list.open.items.length > 0 ? (
          rows(list.open.items, t("openList"))
        ) : list.open.nextCursor ? null : (
          <EmptyState icon={<ListTodo aria-hidden="true" />} title={t("emptyOpen")} />
        )}
        {more("open", list.open)}
      </div>
      {list.done.items.length > 0 || list.done.nextCursor ? (
        <CollapsibleSectionGroup>
          {/* No count while more pages exist: it would only be the loaded number. */}
          <CollapsibleSection title={t("done")} count={list.done.nextCursor ? undefined : list.done.items.length}>
            <div className="flex flex-col gap-2">
              {rows(list.done.items, t("doneList"))}
              {more("done", list.done)}
            </div>
          </CollapsibleSection>
        </CollapsibleSectionGroup>
      ) : null}
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  if (deleting) void list.remove(deleting);
                  setDeleting(null);
                }}
              >
                {t("confirmDelete")}
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
