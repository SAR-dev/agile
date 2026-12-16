"use client";

import { Selection } from "@tiptap/pm/state";
import { type Editor, NodeViewContent, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer, useEditorState } from "@tiptap/react";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { MAX_COLLAPSIBLE_TITLE } from "@/lib/editor/validate-content";
import { cn } from "@/lib/utils";
import { type CollapsibleAttrs, CollapsibleNodeBase } from "./collapsible-node-base";

export type { CollapsibleAttrs };

/** Inserts an empty section with the cursor ready in its body. */
export function insertCollapsible(editor: Editor): void {
  editor
    .chain()
    .focus()
    .insertContent({ type: "collapsible", attrs: { title: "" }, content: [{ type: "paragraph" }] })
    .run();
}

function CollapsibleView({ editor, node, updateAttributes, getPos }: NodeViewProps) {
  const t = useTranslations("editor");
  const editable = useEditorState({ editor, selector: ({ editor: current }) => current.isEditable });
  // Open while editing so nothing is hidden from its author, closed while reading.
  // Toggling is per node view and never stored in the document.
  const [override, setOverride] = React.useState<boolean | null>(null);
  const open = override ?? editable;
  const title = typeof (node.attrs as CollapsibleAttrs).title === "string" ? (node.attrs as CollapsibleAttrs).title : "";

  const focusBody = () => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    const { state, view } = editor;
    view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(pos + 1))).scrollIntoView());
    view.focus();
  };

  return (
    <NodeViewWrapper data-collapsible-node className="wiki-collapsible">
      <div contentEditable={false} className="wiki-collapsible-head flex items-center gap-1.5">
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? t("collapsibleCollapse") : t("collapsibleExpand")}
          onClick={() => setOverride(!open)}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
        >
          <ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} aria-hidden="true" />
        </button>
        {editable ? (
          <input
            value={title}
            maxLength={MAX_COLLAPSIBLE_TITLE}
            placeholder={t("collapsibleTitlePlaceholder")}
            aria-label={t("collapsibleTitle")}
            onChange={(event) => updateAttributes({ title: event.target.value })}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              setOverride(true);
              focusBody();
            }}
            className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground"
          />
        ) : (
          <button type="button" onClick={() => setOverride(!open)} className="min-w-0 flex-1 truncate text-left text-sm font-semibold">
            {title || t("collapsibleUntitled")}
          </button>
        )}
      </div>
      <NodeViewContent className="wiki-collapsible-body" hidden={!open} />
    </NodeViewWrapper>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const CollapsibleNode = CollapsibleNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CollapsibleView);
  },
});
