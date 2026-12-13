"use client";

import { type NodeViewProps, ReactNodeViewRenderer } from "@tiptap/react";
import { hostOf, type LinkEmbedAttrs, LinkEmbedNodeBase } from "./link-embed-node-base";

export type { LinkEmbedAttrs };

function EmbedBody({ attrs }: { attrs: LinkEmbedAttrs }) {
  const host = hostOf(attrs.url);
  return (
    <span className="wiki-link-embed-body">
      <span className="wiki-link-embed-title">{attrs.title || host || attrs.url}</span>
      {attrs.description ? <span className="wiki-link-embed-desc">{attrs.description}</span> : null}
      {host ? <span className="wiki-link-embed-host">{host}</span> : null}
    </span>
  );
}

/** Editor face of the embed card; mirrors `renderHTML` in link-embed-node-base.ts (anchor becomes a span while editing). */
function LinkEmbedView({ node }: NodeViewProps) {
  const attrs = node.attrs as LinkEmbedAttrs;
  return (
    <span className="wiki-link-embed" data-link-embed="" data-url={attrs.url} contentEditable={false}>
      <span className="wiki-link-embed-link">
        {/* biome-ignore lint/performance/noImgElement: external Open Graph images must render as-is; next/image would proxy them server-side */}
        {attrs.image ? <img src={attrs.image} alt="" loading="lazy" decoding="async" className="wiki-link-embed-image" /> : null}
        <EmbedBody attrs={attrs} />
      </span>
    </span>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const LinkEmbedNode = LinkEmbedNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(LinkEmbedView);
  },
});
