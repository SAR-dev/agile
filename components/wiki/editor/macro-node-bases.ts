import { Node } from "@tiptap/core";

/**
 * Server-safe base definitions of the two wiki macros (no React node views):
 * a table of contents and a child-pages list. Both are atoms with no stored
 * attributes - everything they show is derived when the document renders, so a
 * macro can never carry stale (or unauthorised) page titles in saved content.
 */

export const TocMacroNodeBase = Node.create({
  name: "tocMacro",
  group: "block",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: "div[data-toc-macro]" }];
  },

  renderHTML() {
    // lib/wiki/render-html.ts fills the list from the document's headings.
    return ["div", { class: "wiki-toc", "data-toc-macro": "" }];
  },
});

export const ChildPagesMacroNodeBase = Node.create({
  name: "childPagesMacro",
  group: "block",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: "div[data-child-pages-macro]" }];
  },

  renderHTML() {
    // lib/wiki/render-html.ts fills the list from the page's children.
    return ["div", { class: "wiki-child-pages", "data-child-pages-macro": "" }];
  },
});
