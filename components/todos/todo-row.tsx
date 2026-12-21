"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CommentBody } from "@/components/issues/comment-body";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { plainTextFromCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import type { TodoView } from "@/lib/todos/types";
import { cn } from "@/lib/utils";
import { TodoEditor } from "./todo-editor";

export function TodoRow({
  workspaceId,
  todo,
  busy,
  startEditing = false,
  onToggle,
  onSave,
  onDelete,
}: {
  workspaceId: string;
  todo: TodoView;
  busy: boolean;
  startEditing?: boolean;
  onToggle: (done: boolean) => void;
  onSave: (doc: EditorJson) => Promise<string | null>;
  onDelete: () => void;
}) {
  const t = useTranslations("todos");
  const [editing, setEditing] = React.useState(startEditing);
  const done = todo.doneAt !== null;
  const text = plainTextFromCommentJson(todo.bodyJson).trim();
  const name = text.length > 60 ? `${text.slice(0, 60)}…` : text;

  return (
    <li
      id={`todo-${todo.id}`}
      tabIndex={-1}
      className="flex items-start gap-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
    >
      <Checkbox
        className="mt-1"
        checked={done}
        disabled={busy || editing}
        aria-label={done ? t("reopen", { name }) : t("markDone", { name })}
        onCheckedChange={(checked) => onToggle(checked === true)}
      />
      {editing ? (
        <div className="min-w-0 flex-1">
          <TodoEditor
            workspaceId={workspaceId}
            initialDoc={todo.bodyJson}
            ariaLabel={t("editAria")}
            submitLabel={t("save")}
            onCancel={() => setEditing(false)}
            onSave={async (doc) => {
              const problem = await onSave(doc);
              if (!problem) setEditing(false);
              return problem;
            }}
          />
        </div>
      ) : (
        <>
          <CommentBody
            doc={todo.bodyJson}
            text={text}
            className={cn("min-w-0 flex-1 py-0.5", done && "text-muted-foreground line-through")}
          />
          <div className="flex shrink-0 gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              aria-label={t("edit", { name })}
              onClick={() => setEditing(true)}
            >
              <Pencil aria-hidden="true" className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" disabled={busy} aria-label={t("delete", { name })} onClick={onDelete}>
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </>
      )}
    </li>
  );
}
