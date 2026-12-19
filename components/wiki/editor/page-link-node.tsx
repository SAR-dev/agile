"use client";

import type { Editor } from "@tiptap/react";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import type { PageLinkTarget } from "@/lib/wiki/page-links";
import { type PageLinkAttrs, PageLinkNodeBase } from "./page-link-node-base";

/**
 * Resolution of every page link in the open document, keyed by target id:
 * the saved ones resolved by the server in one batched query, the freshly
 * inserted ones resolved by the editor afterwards.
 */
export const PageLinkTargetsContext = React.createContext<ReadonlyMap<string, PageLinkTarget>>(new Map());

/** Inserts a page link at the cursor. */
export function insertPageLink(editor: Editor, page: { id: string }): void {
  editor
    .chain()
    .focus()
    .insertContent({ type: "pageLink", attrs: { pageId: page.id } })
    .run();
}

function PageLinkView({ node }: NodeViewProps) {
  const te = useTranslations("editor");
  const targets = React.useContext(PageLinkTargetsContext);
  const attrs = node.attrs as PageLinkAttrs;
  const target = targets.get(attrs.pageId);
  let state: "ok" | "archived" | "restricted" | "deleted" | "missing" = "missing";
  let label = te("pageLinkFallback");
  if (target?.state === "ok") {
    state = target.archived ? "archived" : "ok";
    label = target.archived ? te("pageLinkArchived", { title: target.title }) : target.title;
  } else if (target?.state === "restricted") {
    state = "restricted";
    label = te("pageLinkRestricted");
  } else if (target?.state === "deleted") {
    state = "deleted";
    label = te("pageLinkDeleted");
  } else if (target?.state === "missing") {
    label = te("pageLinkMissing");
  }
  return (
    <NodeViewWrapper
      as="span"
      className="wiki-page-link"
      data-page-link=""
      data-page-id={attrs.pageId}
      data-state={state}
      contentEditable={false}
    >
      {label}
    </NodeViewWrapper>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const PageLinkNode = PageLinkNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(PageLinkView);
  },
});
