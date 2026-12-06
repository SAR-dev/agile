"use client";

import type { Editor } from "@tiptap/react";
import { AtSign, Check, Code2, Image as ImageIcon, Lightbulb, ListTodo, type LucideIcon, Table2 } from "lucide-react";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { TypeDot } from "@/components/ui/issue-meta";
import { cn } from "@/lib/utils";

export function IssueChip({ issueKey = "ENG-42" }: { issueKey?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-primary-subtle px-1.5 py-0.5 font-mono text-xs text-primary-strong">
      <TypeDot type="task" /> {issueKey}
    </span>
  );
}

export function Mention({ name = "Ana Novak" }: { name?: string }) {
  return <span className="rounded-md bg-accent px-1 text-primary-strong">@{name}</span>;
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
  const has = (name: string) => Boolean(editor?.schema.nodes[name]);
  const insert = (run: (current: Editor) => void) => {
    if (editor) run(editor);
  };

  return (
    <div data-slot="editor-nodes" className={cn("grid gap-2 sm:grid-cols-2", className)}>
      <NodePreview
        label="Callout"
        icon={Lightbulb}
        insertLabel={editor ? "Insert" : undefined}
        onInsert={() =>
          insert((current) => current.chain().focus().insertContent("<blockquote><p>Callout: add a note.</p></blockquote>").run())
        }
      >
        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted p-2 text-sm">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>Callout: decisions made here stay in the page history.</span>
        </div>
      </NodePreview>

      <NodePreview
        label="Issue chip"
        icon={ListTodo}
        insertLabel={editor ? "Insert" : undefined}
        onInsert={() =>
          insert((current) => {
            current
              .chain()
              .focus()
              .insertContent({ type: "text", text: "ENG-42", marks: [{ type: "link", attrs: { href: "/issues/ENG-42" } }] })
              .run();
          })
        }
      >
        <p className="text-sm">
          Blocked by <IssueChip /> — waiting on review.
        </p>
      </NodePreview>

      <NodePreview
        label="Mention"
        icon={AtSign}
        insertLabel={editor ? "Insert" : undefined}
        onInsert={() =>
          insert((current) => {
            current
              .chain()
              .focus()
              .insertContent({ type: "text", text: "@Ana Novak", marks: [{ type: "link", attrs: { href: "/people/ana" } }] })
              .run();
          })
        }
      >
        <p className="text-sm">
          Ping <Mention /> for the API contract.
        </p>
      </NodePreview>

      <NodePreview
        label="Task list"
        icon={ListTodo}
        insertLabel={editor && has("taskList") ? "Insert" : undefined}
        onInsert={() => insert((current) => current.chain().focus().toggleTaskList().run())}
      >
        <ul className="flex flex-col gap-1 text-sm">
          <li className="flex items-center gap-2">
            <span className="flex size-4 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Check className="size-4" />
            </span>
            <span className="text-muted-foreground line-through">Draft the spec</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="size-4 rounded-md border border-border-strong" /> Review with the team
          </li>
        </ul>
      </NodePreview>

      <NodePreview
        label="Table"
        icon={Table2}
        insertLabel={editor && has("table") ? "Insert" : undefined}
        onInsert={() => insert((current) => current.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run())}
      >
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border text-xs">
          <span className="bg-muted px-2 py-1 font-medium">Owner</span>
          <span className="bg-muted px-2 py-1 font-medium">Status</span>
          <span className="bg-card px-2 py-1">Platform</span>
          <span className="bg-card px-2 py-1">In review</span>
        </div>
      </NodePreview>

      <NodePreview
        label="Code block"
        icon={Code2}
        insertLabel={editor ? "Insert" : undefined}
        onInsert={() => insert((current) => current.chain().focus().toggleCodeBlock().run())}
      >
        <pre className="overflow-x-auto rounded-lg bg-muted p-2 font-mono text-xs">{"const page = await getPage(id);"}</pre>
      </NodePreview>

      <NodePreview
        label="Image"
        icon={ImageIcon}
        insertLabel={editor && has("image") ? "Insert" : undefined}
        onInsert={() => insert((current) => current.chain().focus().setImage({ src: "/images/diagram.png", alt: "Diagram" }).run())}
      >
        <div className="flex h-16 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border-strong bg-muted text-xs text-muted-foreground">
          <ImageIcon className="size-4" /> diagram.png
        </div>
      </NodePreview>
    </div>
  );
}
