import { Node } from "@tiptap/core";

export type LinkEmbedAttrs = {
  url: string;
  title: string;
  description: string;
  image: string | null;
};

export function hostOf(url: unknown): string {
  try {
    return new URL(String(url)).hostname;
  } catch {
    return "";
  }
}

/**
 * Server-safe base definition of the link-embed card (no React node
 * view): used by generateHTML on the server (lib/wiki/render-html.ts).
 * The client file (link-embed-node.tsx) extends this with the editor face.
 * Metadata is fetched server-side by `fetchLinkEmbedAction` and stored as
 * attrs, so the published view needs no runtime fetching.
 */
export const LinkEmbedNodeBase = Node.create({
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
        parseHTML: (element) => (element.querySelector(".wiki-link-embed-title")?.textContent ?? "").slice(0, 300),
        renderHTML: () => ({}),
      },
      description: {
        default: "",
        parseHTML: (element) => (element.querySelector(".wiki-link-embed-desc")?.textContent ?? "").slice(0, 1000),
        renderHTML: () => ({}),
      },
      image: {
        default: null,
        parseHTML: (element) => {
          const src = element.querySelector("img")?.getAttribute("src") ?? "";
          return /^https?:\/\//i.test(src) && src.length <= 2048 ? src : null;
        },
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-link-embed]",
        // Malformed markup stays plain text instead of an atom that fails validation on save.
        getAttrs: (element) => {
          const url = element.getAttribute("data-url") ?? "";
          if (url.length > 2048 || !/^https?:\/\/[^/]+/i.test(url) || /:\/\/(?:[^/?#]*@)/.test(url)) return false;
          return { url };
        },
      },
    ];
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
        ...(attrs.image
          ? [["img", { src: attrs.image, alt: "", loading: "lazy", decoding: "async", class: "wiki-link-embed-image" }]]
          : []),
        body,
      ],
    ];
  },
});
