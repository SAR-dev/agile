"use client";

import type { Node as PmNode } from "@tiptap/pm/model";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer, useEditorState } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { headingIdsForTitles } from "@/lib/wiki/headings";
import { ChildPagesMacroNodeBase, TocMacroNodeBase } from "./macro-node-bases";

export type TocEntry = { id: string; title: string; level: number };

/**
 * Headings h1-h3 in document order with the same anchor ids the reading view
 * assigns, so a table of contents built in the editor matches the published one.
 */
export function tocEntriesOf(doc: PmNode): TocEntry[] {
  const headings: { title: string; level: number }[] = [];
  doc.descendants((node) => {
    if (node.type.name === "heading") {
      const level = Number(node.attrs.level ?? 1);
      if (level <= 3) headings.push({ title: node.textContent, level });
    }
    return true;
  });
  const ids = headingIdsForTitles(headings.map((heading) => heading.title));
  return headings.map((heading, index) => ({ ...heading, id: ids[index] ?? "" }));
}

function TocMacroView({ editor }: NodeViewProps) {
  const te = useTranslations("editor");
  // Compare serialized entries, not a fresh array, so the view only re-renders when the TOC really changes.
  const tocJson = useEditorState({
    editor,
    selector: ({ editor: current }) => JSON.stringify(tocEntriesOf(current.state.doc)),
  });
  const entries = React.useMemo(() => JSON.parse(tocJson) as TocEntry[], [tocJson]);
  return (
    <NodeViewWrapper data-toc-macro="" className="wiki-toc" contentEditable={false}>
      <p className="wiki-toc-title">{te("tocLabel")}</p>
      {entries.length === 0 ? (
        <p className="wiki-toc-empty">{te("tocEmpty")}</p>
      ) : (
        <ul>
          {entries.map((entry) => (
            <li key={entry.id} data-level={entry.level}>
              <span>{entry.title}</span>
            </li>
          ))}
        </ul>
      )}
    </NodeViewWrapper>
  );
}

function ChildPagesMacroView() {
  const te = useTranslations("editor");
  return (
    <NodeViewWrapper data-child-pages-macro="" className="wiki-child-pages" contentEditable={false}>
      <p className="wiki-child-pages-placeholder">{te("childPagesPlaceholder")}</p>
    </NodeViewWrapper>
  );
}

/** Editor face of the table of contents: computed live from the document's headings. */
export const TocMacroNode = TocMacroNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(TocMacroView);
  },
});

/** Editor face of the child-pages macro: a placeholder until the page is published. */
export const ChildPagesMacroNode = ChildPagesMacroNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ChildPagesMacroView);
  },
});
