import { Node } from "@tiptap/core";

export type CollapsibleAttrs = {
  title: string;
};

/**
 * Server-safe base definition of the collapsible section (no React node
 * view): used by generateHTML on the server (lib/wiki/render-html.ts). The
 * client file (collapsible-node.tsx) extends this with the editor face.
 *
 * Only the title is stored. Whether a section is open is view state: the
 * published page renders a native, closed `<details>`, and the editor keeps
 * its own open flag per node view. The body is a plain block container, so it
 * holds anything a page holds (text, lists, code, images, tables).
 */
export const CollapsibleNodeBase = Node.create({
  name: "collapsible",
  group: "block",
  content: "block+",
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      title: {
        default: "",
        parseHTML: (element) => element.querySelector("summary")?.textContent ?? "",
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "details[data-collapsible]", contentElement: ".wiki-collapsible-body" }];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as CollapsibleAttrs;
    const title = typeof attrs.title === "string" ? attrs.title : "";
    return [
      "details",
      { class: "wiki-collapsible", "data-collapsible": "" },
      ["summary", {}, title],
      ["div", { class: "wiki-collapsible-body" }, 0],
    ];
  },
});
