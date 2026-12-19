import { Node } from "@tiptap/core";
import { PAGE_LINK_ID } from "@/lib/wiki/content";

export type PageLinkAttrs = { pageId: string };

/**
 * Server-safe base definition of a wiki page link (no React node view).
 *
 * Only the target id is stored. The label, href and access state are resolved
 * when the document is rendered (lib/wiki/render-html.ts, page-link-node.tsx),
 * so renaming or moving the target never breaks an existing link, and a
 * restricted target can never leak its title through stored content.
 */
export const PageLinkNodeBase = Node.create({
  name: "pageLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      pageId: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-page-id") ?? "",
        renderHTML: (attributes) => ({ "data-page-id": String(attributes.pageId ?? "") }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "a[data-page-link]",
        // Malformed markup stays plain text instead of an atom that fails validation on save.
        getAttrs: (element) => {
          const pageId = element.getAttribute("data-page-id") ?? "";
          return PAGE_LINK_ID.test(pageId) ? { pageId } : false;
        },
      },
    ];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as PageLinkAttrs;
    // The renderer fills the label and href; without a resolver this stays a neutral anchor.
    return ["a", { class: "wiki-page-link", "data-page-link": "", "data-page-id": attrs.pageId }];
  },
});
