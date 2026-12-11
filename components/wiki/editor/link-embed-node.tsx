"use client";

import { Node, type NodeViewProps, ReactNodeViewRenderer } from "@tiptap/react";

export type LinkEmbedAttrs = {
  url: string;
  title: string;
  description: string;
  image: string | null;
};

function hostOf(url: unknown): string {
  try {
    return new URL(String(url)).hostname;
  } catch {
    return "";
  }
}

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

/** Editor face of the embed card; mirrors `renderHTML` below (anchor becomes a span while editing). */
function LinkEmbedView({ node }: NodeViewProps) {
  const attrs = node.attrs as LinkEmbedAttrs;
  return (
    <span className="wiki-link-embed" data-link-embed="" data-url={attrs.url} contentEditable={false}>
      <span className="wiki-link-embed-link">
        {/* biome-ignore lint/performance/noImgElement: external Open Graph images must render as-is; next/image would proxy them server-side */}
        {attrs.image ? <img src={attrs.image} alt="" className="wiki-link-embed-image" /> : null}
        <EmbedBody attrs={attrs} />
      </span>
    </span>
  );
}

/**
 * Link embed card (Open Graph preview), created when a bare URL is pasted in
 * the wiki editor. Metadata is fetched server-side by `fetchLinkEmbedAction`
 * and stored as attrs, so the published view needs no runtime fetching.
 */
export const LinkEmbedNode = Node.create({
  name: "linkEmbed",
  group: "block",
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      url: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-url") ?? "",
        renderHTML: (attributes) => ({ "data-url": String(attributes.url ?? "") }),
      },
      title: {
        default: "",
        parseHTML: (element) => element.querySelector(".wiki-link-embed-title")?.textContent ?? "",
        renderHTML: () => ({}),
      },
      description: {
        default: "",
        parseHTML: (element) => element.querySelector(".wiki-link-embed-desc")?.textContent ?? "",
        renderHTML: () => ({}),
      },
      image: {
        default: null,
        parseHTML: (element) => element.querySelector("img")?.getAttribute("src") ?? null,
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-link-embed]" }];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as LinkEmbedAttrs;
    const host = hostOf(attrs.url);
    const body: unknown[] = [
      "span",
      { class: "wiki-link-embed-body" },
      ["span", { class: "wiki-link-embed-title" }, attrs.title || host || attrs.url],
      ...(attrs.description ? [["span", { class: "wiki-link-embed-desc" }, attrs.description]] : []),
      ...(host ? [["span", { class: "wiki-link-embed-host" }, host]] : []),
    ];
    return [
      "div",
      { class: "wiki-link-embed", "data-link-embed": "", "data-url": attrs.url },
      [
        "a",
        { href: attrs.url, target: "_blank", rel: "noreferrer noopener", class: "wiki-link-embed-link" },
        ...(attrs.image ? [["img", { src: attrs.image, alt: "", class: "wiki-link-embed-image" }]] : []),
        body,
      ],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(LinkEmbedView);
  },
});
