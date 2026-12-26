"use client";

import type { Editor } from "@tiptap/react";
import { Check, Code2, Lightbulb, ListTodo, type LucideIcon, Table2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

export function TicketChip({ ticketKey = "ENG-42" }: { ticketKey?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-primary-subtle px-1.5 py-0.5 font-mono text-xs text-primary-strong">
      <TypeDot type="task" /> {ticketKey}
    </span>
  );
}

function NodePreview({
  label,
  icon: Icon,
  insertLabel,
  onInsert,
  children,
}: {
  label: string;
  icon: LucideIcon;
  insertLabel?: string;
  onInsert?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="editor-node" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Icon className="size-4" /> {label}
        </span>
        {insertLabel ? (
          <Button type="button" size="sm" variant="ghost" onClick={onInsert}>
            {insertLabel}
          </Button>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function EditorNodes({ editor, className }: { editor?: Editor | null; className?: string }) {
  const t = useTranslations("wiki");
  const has = (name: string) => Boolean(editor?.schema.nodes[name]);
  const insert = (run: (current: Editor) => void) => {
    if (editor) run(editor);
  };

  return (
    <div data-slot="editor-nodes" className={cn("grid gap-2 sm:grid-cols-2", className)}>
      <NodePreview
        label={t("callout")}
        icon={Lightbulb}
        insertLabel={editor ? t("insert") : undefined}
        onInsert={() =>
          insert((current) =>
            current
              .chain()
              .focus()
              .insertContent({
                type: "panel",
                attrs: { kind: "info" },
                content: [{ type: "paragraph", content: [{ type: "text", text: t("calloutNote") }] }],
              })
              .run(),
          )
        }
      >
        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted p-2 text-sm">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>{t("calloutExample")}</span>
        </div>
      </NodePreview>

      <NodePreview label={t("ticketRef")} icon={ListTodo}>
        <p className="text-sm">
          {t.rich("ticketRefHelp", { key: "ENG-42", chip: (chunks: React.ReactNode) => <TicketChip ticketKey={String(chunks)} /> })}
        </p>
      </NodePreview>

      <NodePreview
        label={t("taskList")}
        icon={ListTodo}
        insertLabel={editor && has("taskList") ? t("insert") : undefined}
        onInsert={() => insert((current) => current.chain().focus().toggleTaskList().run())}
      >
        <ul className="flex flex-col gap-1 text-sm">
          <li className="flex items-center gap-2">
            <span className="flex size-4 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Check className="size-4" />
            </span>
            <span className="text-muted-foreground line-through">{t("taskDoneExample")}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="size-4 rounded-md border border-border-strong" /> {t("taskOpenExample")}
          </li>
        </ul>
      </NodePreview>

      <NodePreview
        label={t("table")}
        icon={Table2}
        insertLabel={editor && has("table") ? t("insert") : undefined}
        onInsert={() => insert((current) => current.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run())}
      >
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border text-xs">
          <span className="bg-muted px-2 py-1 font-medium">{t("tableOwner")}</span>
          <span className="bg-muted px-2 py-1 font-medium">{t("tableStatus")}</span>
          <span className="bg-card px-2 py-1">{t("tablePlatform")}</span>
          <span className="bg-card px-2 py-1">{t("tableInReview")}</span>
        </div>
      </NodePreview>

      <NodePreview
        label={t("codeBlock")}
        icon={Code2}
        insertLabel={editor ? t("insert") : undefined}
        onInsert={() => insert((current) => current.chain().focus().toggleCodeBlock().run())}
      >
        <pre className="overflow-x-auto rounded-lg bg-muted p-2 font-mono text-xs">{"const page = await getPage(id);"}</pre>
      </NodePreview>
    </div>
  );
}
