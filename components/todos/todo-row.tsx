"use client";

import { Check, Clock, Link2, Pencil, Trash2, Undo2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { CommentBody, docLinks } from "@/components/tickets/comment-body";
import { Button } from "@/components/ui/button";
import { plainTextFromCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import { formatDateTime } from "@/lib/format/date";
import type { TodoView } from "@/lib/todos/types";
import { cn } from "@/lib/utils";
import { TodoEditor } from "./todo-editor";

const subscribeNever = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const noTimeZone = () => null;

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
  const locale = useLocale();
  // The server does not know the browser's zone, so the time appears after hydration.
  const timeZone = React.useSyncExternalStore(subscribeNever, browserTimeZone, noTimeZone);
  const [editing, setEditing] = React.useState(startEditing);
  const done = todo.doneAt !== null;
  const text = plainTextFromCommentJson(todo.bodyJson).trim();
  const name = text.length > 60 ? `${text.slice(0, 60)}…` : text;

  const toggleLabel = done ? t("reopen", { name }) : t("markDone", { name });
  // Items added from the app link back to their source; the link becomes a button, the text stays plain.
  // A typed item keeps its own links inline and rich.
  const fromSource = todo.sourceType !== null;

  return (
    <li
      id={`todo-${todo.id}`}
      tabIndex={-1}
      className="group px-4 py-3 outline-none transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-inset"
    >
      {editing ? (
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
      ) : (
        <>
          <CommentBody
            doc={todo.bodyJson}
            text={text}
            plainLinks={fromSource}
            className={cn("leading-relaxed", done && "text-muted-foreground line-through")}
          />
          <div className="mt-1.5 flex min-h-8 items-center justify-between gap-2">
            <time dateTime={todo.createdAt} className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              {timeZone ? (
                <>
                  <Clock aria-hidden="true" className="size-3.5" />
                  {formatDateTime(todo.createdAt, locale, timeZone)}
                </>
              ) : null}
            </time>
            {/* Shown on hover or focus; on touch screens, tapping the row focuses it. */}
            <div className="pointer-events-none flex shrink-0 gap-0.5 opacity-0 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={busy}
                aria-label={toggleLabel}
                title={done ? t("markUndone") : t("markAsDone")}
                onClick={() => onToggle(!done)}
              >
                {done ? <Undo2 aria-hidden="true" className="size-4" /> : <Check aria-hidden="true" className="size-4" />}
              </Button>
              {fromSource
                ? docLinks(todo.bodyJson).map((link) => (
                    <Button key={link.href} asChild variant="ghost" size="icon-sm">
                      <a href={link.href} aria-label={t("openLink", { name: link.text })} title={link.text}>
                        <Link2 aria-hidden="true" className="size-4" />
                      </a>
                    </Button>
                  ))
                : null}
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
          </div>
        </>
      )}
    </li>
  );
}
